'use strict';
/**
 * phases.js — フェーズ↔スキルの対応、結果→Project フィールド意図への変換、
 * watchdog の判断ロジック。すべて純粋関数（I/O なし）でテスト可能にする。
 */

// 質問の形の検証は worker の結果と同じ 1 か所（contract.js）を使う（#2565・bin/autopilot-ask）
const { matchesGlob } = require('path');
const { questionListErrors } = require('./contract');
const { questionEvaluationErrors, evaluationLines, MAX_EVALUATION_LINE } = require('./consultation');
const { isWebpackServerProcess } = require('./dev-server');
const { isDesignStart, hasAgreementLine } = require('./epic-design-gate');
const { latestTurn } = require('./epic-turn');
const { epicCut, epicHalted, epicUnsplit } = require('./human-action');
const { sameAnswer, emptyAnswer } = require('./answer-draft');

/**
 * 子 claude を起動する既定コマンド。
 * **非対話**で動かすため `--allowedTools` を広げ、`gh`/`git` 等の Bash 実行で
 * 権限プロンプト（= 課題2 の停止要因）が出ないようにする。コントラクト §1 準拠。
 * 上書きは CLI の `--command` または env `AUTOPILOT_CLAUDE_CMD`。
 */
const DEFAULT_CLAUDE_COMMAND =
    'claude --permission-mode acceptEdits --allowedTools Bash Edit Read Glob Grep WebFetch';

/**
 * worker に渡さない、人間の個人のトークンの環境変数（#2908・脅威 T6）。
 * daemon は読み取りに個人のトークンを使う（`project.readToken()`）が、worker は書きこみも読み取りも
 * `bin/bot-gh`（Bot のトークン）で足りる。worker は公開リポジトリの文を読んで動くので、操られたときに
 * 人間の権限（private のリポジトリなど）へ届かないよう、環境から外す。
 */
const PERSONAL_TOKEN_ENV_KEYS = Object.freeze(['GH_TOKEN', 'GITHUB_TOKEN', 'AUTOPILOT_READ_TOKEN']);

/**
 * 端末へ渡す worker の環境から、個人のトークンを落とす（純粋関数・#2908）。
 * @param {object} [env] 渡そうとした環境
 * @returns {object} 個人のトークンを除いた新しいオブジェクト
 */
function workerLaunchEnv(env) {
    const out = {};
    for (const [k, v] of Object.entries(env || {})) {
        if (!PERSONAL_TOKEN_ENV_KEYS.includes(k)) out[k] = v;
    }
    return out;
}

/**
 * worker の起動コマンドを `env -u ...` で包む（純粋関数・#2908）。
 * tmux の server・herdr の server は daemon の環境（個人のトークン入り）を受け継いでおり、
 * `-e` / `--env` で足さなくても pane に入る。そのため、起動の 1 か所で必ず外す（空にするのでなく消す。
 * 空の `GH_TOKEN` だと gh が保存済みの認証へ黙って戻るため・#2534）。
 * @param {string} command 起動コマンド（シェルの 1 行）
 * @returns {string} 包んだコマンド（空ならそのまま）
 */
function workerLaunchCommand(command) {
    if (!command) return command;
    const unset = PERSONAL_TOKEN_ENV_KEYS.map((k) => `-u ${k}`).join(' ');
    return `env ${unset} ${command}`;
}

/** 既定のベースブランチ（PR 先・worktree 分岐元） */
const DEFAULT_BASE_BRANCH = 'develop';

/** autopilot が Issue ごとに切る head ブランチの既定接頭辞（bin/autopilot-worktree と同一規約）。 */
const AUTOPILOT_BRANCH_PREFIX = 'topic/autopilot-';

/**
 * Issue 番号 → autopilot の head ブランチ名（純粋関数）。
 * autopilot の PR は base に関わらず必ずこの head ブランチを持つ（bin/autopilot-worktree が
 * `topic/autopilot-<N>` を切る）。これを使うと PR が非デフォルト base 宛て（EPIC サブ Issue を
 * 親 epic ブランチに積む等）でも base 非依存に PR を特定できる（#831）。
 * @param {number} issueNumber Issue 番号
 * @param {string} [prefix] ブランチ接頭辞（既定 `topic/autopilot-`。呼び出し側が env で上書き可）
 * @returns {string} head ブランチ名
 */
function autopilotHeadBranch(issueNumber, prefix = AUTOPILOT_BRANCH_PREFIX) {
    return `${prefix}${issueNumber}`;
}

/**
 * Issue にひも付く PR の一覧から「マージ済み」とみなすか（純粋関数・#831 / #2498）。
 *
 * マージ済みの PR が 1 つでもあれば true。ただし **open の PR が 1 つでもあれば false**。
 * 同じ head ブランチ（`topic/autopilot-<N>`）で PR を分けて出す Issue では、前の PR がマージ済みでも
 * いま開いている PR が本物で、人間のレビュー待ち。前の PR を見て Close へ進めると Issue を
 * 早く閉じてしまう（#1934 で起きた）。CLOSED（マージせずに閉じた）PR は判断に使わない。
 * 入力は `gh pr list --json state` の `{state}` でも、GraphQL の `{merged, state}` でもよい。
 * @param {Array<{state?:string, merged?:boolean}>} prs
 * @returns {boolean}
 */
function hasMergedHeadPr(prs) {
    const list = (Array.isArray(prs) ? prs : []).filter(Boolean);
    if (list.some((p) => p.state === 'OPEN')) return false;
    return list.some((p) => p.state === 'MERGED' || p.merged === true);
}

/**
 * 宣言 base を「追従に使う ref（`origin/<branch>`）」へ正規化する（純粋関数・#950）。
 *
 * autopilot の worktree ブランチは作成時点の base から分岐するが、その後 base が前進しても
 * 自動で追従しない。長時間・複数日にまたがる implement（checkpoint / Blocked 復旧などで再開が
 * 遅れる）ではブランチが古い起点のままになり PR が大量コンフリクトになる（#932）。着手/PR 化時に
 * この ref へ追従（merge）して stale 化を防ぐ。ローカルブランチではなく **リモート追跡 ref** を
 * 使うのは、最新の origin を fetch した直後の状態に確実に合わせるため。
 * @param {string|null} base 宣言 base（`autopilot-base:` 由来。null/空 は既定 develop）
 * @param {string} [defaultBase] 既定 base（既定 {@link DEFAULT_BASE_BRANCH}）
 * @returns {string} 追従 ref（例 `origin/develop`）。`origin/` は重複させない
 */
function resolveBaseRef(base, defaultBase = DEFAULT_BASE_BRANCH) {
    const b = (base && String(base).trim()) || defaultBase;
    return b.startsWith('origin/') ? b : `origin/${b}`;
}

/**
 * 手順（human-action.js の `restartSteps`）が、Status を動かすことを求めているか（純粋関数）。
 * 分解の途中で止まった EPIC の手順は 🙋 を外すだけなので、「🙋 を取るだけでは動きません」と書かない（#6308）。
 */
const stepsMoveStatus = (steps) => /Status を /.test(steps || '');

/**
 * 止まったときのコメントの「人間の対応」（純粋関数・#6071）。分解済みの EPIC は 🙋 を外すだけでは動かないので、モニターの
 * ツールチップと同じ手順（human-action.js の `restartSteps`）を書く。分解の途中で止まった EPIC も同じ（#6308）。
 * @param {string|null} steps 分解済みの EPIC と、分解の途中で止まった EPIC の手順。ほかは null
 * @param {string} usual ふつうの Issue の文
 * @param {string} [first] 手順の前に書く、そのコメントだけの確かめること
 * @returns {string}
 */
function humanStepsText(steps, usual, first = '') {
    return `**人間の対応**: ${steps ? `${first}${stepsMoveStatus(steps) ? 'この EPIC は、🙋 を取るだけでは動きません。' : ''}${steps}。` : usual}`;
}

/**
 * base 追従（#950）でコンフリクトし自動追従できなかったときの Blocked コメント本文（純粋関数）。
 * 勝手にコンフリクトを解決せず、merge を中断（`--abort`）して元に戻したうえで人間へ渡す。
 * @param {string} skill フェーズスキル名
 * @param {number} issue Issue 番号
 * @param {string} baseRef 追従しようとした ref（例 `origin/develop`）
 * @param {string} detail サニタイズ済みの git 出力（呼び出し側で {@link sanitizeForSurface} 済み）
 * @param {string|null} [steps] {@link humanStepsText}
 * @returns {string} Blocked コメント本文
 */
function baseFollowConflictBody(skill, issue, baseRef, detail, steps = null) {
    return (
        `🤖 autopilot: \`${skill}\` フェーズの着手時に、作業ブランチを最新の base（\`${baseRef}\`）へ` +
        '自動追従（merge）しようとしましたが**コンフリクト**したため、安全のため merge を中断して' +
        '元に戻し **Blocked** にしました（古い起点のまま進めると PR が大量コンフリクトになるため）。\n\n' +
        `**詳細（サニタイズ済み）**: ${escapeMarkers(detail || '（ローカルログ参照）')}\n\n` +
        humanStepsText(steps, 'worktree で base を手動 merge / rebase してコンフリクトを解決し、`🙋 HITL` を外すと autopilot が再開します。',
            'worktree で base を手動 merge / rebase してコンフリクトを解決してください。')
    );
}

/**
 * base 追従のコンフリクトを AI（resolve-conflict）でも解消できなかったときの Blocked コメント本文
 * （純粋関数・#1348）。worker が中断理由をコメント済みのことが多いので、ここは要点だけ書く。
 * @param {string} baseRef 追従しようとした ref（例 `origin/develop`）
 * @param {string[]} files コンフリクトしたファイル
 * @param {string} reason サニタイズ済みの理由（worker の要約か runner の失敗理由）
 * @param {string|null} [steps] {@link humanStepsText}
 * @returns {string} コメント本文
 */
function resolveConflictFailureBody(baseRef, files, reason, steps = null) {
    const list = (files || []).slice(0, 20).map((f) => `- \`${f}\``).join('\n') || '- （不明）';
    return (
        `🤖 autopilot: 作業ブランチを最新の base（\`${baseRef}\`）へ merge したところコンフリクトしたため、` +
        'AI（`autopilot-resolve-conflict`）で解消を試みましたが、**解消できませんでした**。' +
        'merge は中断して元に戻してあります。\n\n' +
        `**コンフリクトしたファイル**:\n${list}\n\n` +
        `**理由**: ${escapeMarkers(reason || '（ローカルログ参照）')}\n\n` +
        humanStepsText(steps, '解消方針をコメントで指示して `🙋 HITL` を外すか、手で解消して push してから `🙋 HITL` を外してください。',
            '解消方針をコメントで指示するか、手で解消して push してください。')
    );
}

/**
 * worktree の `git status --porcelain` を、消してよい生成物とそれ以外に分ける（純粋関数・#3841）。
 * 消してよいのは**未追跡**（`??`）の Python のキャッシュ（`__pycache__/` の下と `*.pyc`）だけ。
 * 追跡しているファイルの変更・ほかの未追跡・引用符の付く名前・上へ出るパスは消さない（blocking）。
 * 生成物が残ると base への追従が `skipped-dirty` で止まり、resolve-conflict が空回りした。
 * @param {string} porcelain `git status --porcelain` の出力
 * @returns {{disposable: string[], blocking: string[]}} どちらもパス（porcelain のまま）
 */
function classifyDirtyWorktree(porcelain) {
    const disposable = [];
    const blocking = [];
    for (const line of String(porcelain || '').split('\n')) {
        if (!line.trim()) continue;
        const code = line.slice(0, 2);
        const file = line.slice(3);
        const segments = file.replace(/\/$/, '').split('/');
        const generated = segments.includes('__pycache__') || /\.pyc$/.test(file);
        const safe = !file.startsWith('"') && !segments.includes('..') && !file.startsWith('/');
        if (code === '??' && generated && safe) disposable.push(file);
        else blocking.push(file);
    }
    return { disposable, blocking };
}

/**
 * worktree が汚れていて base へ追従できないときの Blocked コメント本文（純粋関数・#3841）。
 * resolve-conflict を頼んでも汚れは消えないので、同じ頼みを繰り返さずに人間へ渡す。
 * @param {string} baseRef 追従しようとした ref（例 `origin/develop`）
 * @param {string[]} files 汚れているファイル（消してよい生成物を除いたもの）
 * @param {string|null} [steps] {@link humanStepsText}
 * @returns {string} コメント本文
 */
function dirtyWorktreeBlockBody(baseRef, files, steps = null) {
    const all = files || [];
    const shown = all.slice(0, 20).map((f) => `- \`${f}\``).join('\n') || '- （不明）';
    const rest = all.length > 20 ? `\n- ほか ${all.length - 20} 件` : '';
    return (
        `🤖 autopilot: PR のコンフリクトを解消するため、作業ブランチを最新の base（\`${baseRef}\`）へ ` +
        'merge しようとしましたが、**worktree にコミットしていない変更や未追跡のファイルがある**ため、' +
        'merge を始められませんでした。AI に頼んでも変わらないので、繰り返さずに **Blocked** にしました。\n\n' +
        `**汚れているファイル**:\n${shown}${rest}\n\n` +
        humanStepsText(steps, 'worktree でこれらのファイルを消すかコミットしてから、`🙋 HITL` を外してください。',
            'worktree でこれらのファイルを消すかコミットしてください。') +
        '要らない生成物なら `.gitignore` に足すと、次から止まりません。'
    );
}

/**
 * 連携 PR のコンフリクト状態（クライアント共有・自己完結・#1348）。OPEN の PR だけを見る。
 * GitHub の `mergeable` は非同期に計算されるので、未確定（UNKNOWN / 未取得）は `unknown` とする。
 * @param {Array<{state:string, mergeable?:string|null}>} prs board item の prs
 * @returns {'conflict'|'unknown'|'clean'|null} OPEN の PR が無ければ null
 */
function prConflictState(prs) {
    const open = (Array.isArray(prs) ? prs : []).filter((p) => p && p.state === 'OPEN');
    if (!open.length) return null;
    if (open.some((p) => p.mergeable === 'CONFLICTING')) return 'conflict';
    if (open.some((p) => p.mergeable !== 'MERGEABLE')) return 'unknown';
    return 'clean';
}

/**
 * モニタの「コンフリクト解消」ボタンを出してよいか（クライアント共有・自己完結・#1348）。
 * OPEN の PR がコンフリクトしていて、終端でなく、worker が走っていないときだけ。
 * ブラウザに埋め込むため {@link prConflictState} を呼ばずに同じ判定を内側に持つ。
 * @param {object} item board item（status / issue / prs）
 * @param {number[]} [runningIssues] 実行中の Issue 番号
 * @returns {boolean}
 */
function canResolveConflict(item, runningIssues) {
    if (!item || ['Close', 'Done'].includes(item.status)) return false;
    if ((runningIssues || []).includes(item.issue)) return false;
    const prs = Array.isArray(item.prs) ? item.prs : [];
    return prs.some((p) => p && p.state === 'OPEN' && p.mergeable === 'CONFLICTING');
}

/**
 * base 追従（#950）後にリモートへ push すべきか（純粋関数）。
 *
 * `followBaseBranch` は base をローカルブランチへ merge するだけで push しない。
 *  - 新ブランチ作業フェーズ（implement・pr なし）は、この後 worker 自身が自分の commit を
 *    push する（その push が merge も運ぶ）ので、ここでの push は不要。
 *  - PR ブランチ作業フェーズ（review / address-review・pr あり）は、worker が必ずしも
 *    push しないため、clean な追従（`followed`）の後にこの merge を push しないと**リモートの
 *    PR が CONFLICTING のまま**になり mergeable にならない（#953/#954 の退行）。
 * したがって「pr が真 かつ follow 結果が followed」のときだけ push する。`current`（既に最新）/
 * `skipped-dirty`（未コミット変更）/`conflict`（中断済み）は push 対象外。
 * @param {number|string|null|undefined} pr PR 番号（PR ブランチ作業フェーズのときだけ真）
 * @param {string} followStatus followBaseBranch の status
 * @returns {boolean} push すべきなら true
 */
function shouldPushAfterFollow(pr, followStatus) {
    return Boolean(pr) && followStatus === 'followed';
}

/**
 * Issue 本文から「明示的に宣言されたベースブランチ」を抽出する（純粋関数）。
 *
 * 既定では develop から分岐し PR も develop 宛てにするが、EPIC のサブ Issue など
 * 「親 epic ブランチに積みたい」ケースでは、Issue 本文で base を明示できる。実装フェーズの
 * 振る舞いを人間（implement スキルの判断）任せにせず、宣言があれば確実に効かせるための防御策。
 *
 * 認識する書式（いずれか）:
 *  1. ディレクティブ: `autopilot-base: <branch>`。**行頭のみ**反応する（HTML コメントが
 *     行頭から始まる場合は `<!-- autopilot-base: x -->` も可）。本文の途中で
 *     「autopilot-base: と書くと…」のように**言及**しただけでは発火しない。最優先。
 *  2. 行頭の「ベースブランチ」/「base branch」ラベル（`##` 見出し可）。ブランチ名は
 *     同一行の `` : `branch` ``、または直後の（空白行のみ挟んだ）**最初の非空行**にある
 *     バッククォート囲みから拾う。
 *
 * いずれも無ければ null（= 既定 develop）。誤検出を避けるため、明示宣言があるときだけ返す。
 *
 * フォールバック(2) は #938 / #941 で誤マッチ事故を起こしたため厳格化してある:
 *  - **行頭アンカー**（`^ … /im`）で、本文中に現れる識別子 `parseBaseBranch` / `baseBranch`
 *    を拾わない（ディレクティブ規約の「誤マッチ回避」と同じく行頭のみ発火）。
 *  - 英語は**区切り必須** `base[ -]branch` にして camelCase 識別子 `baseBranch` を弾く。
 *  - 改行跨ぎは**空白行のみ**許可し、ラベルの後に内容行があればそこで打ち切る
 *    （後続の無関係な行のバッククォート語を拾わない）。
 * @param {string} body Issue 本文
 * @returns {string|null} 宣言されたベースブランチ名、無ければ null
 */
function parseBaseBranch(body) {
    if (!body) return null;
    const directive = body.match(/^(?:<!--\s*)?autopilot-base:\s*`?([\w.\/-]+)`?/im);
    if (directive) return directive[1];
    const section = body.match(
        /^[ \t]*#{0,6}[ \t]*(?:ベースブランチ|base[ -]branch)[ \t]*[:：]?[ \t]*(?:`?([\w.\/-]+)`?[ \t]*\r?$|\r?\n(?:[ \t]*\r?\n)*[^\n`]*?`([\w.\/-]+)`)/im,
    );
    if (section) return section[1] || section[2];
    return null;
}

/**
 * 本文から base の宣言を消す（純粋関数・#3793）。宣言の topic が先に消えた Issue を develop 宛てに戻すのに使う。
 * 行頭の `autopilot-base:` だけを消し、文の途中の言及は残す（{@link parseBaseBranch} が反応する形と同じ）。
 * 複数行の HTML コメントの頭・最後の行にあるときは `<!--`・`-->` を残す（閉じが消えると、続く本文が全部隠れる）。
 * 消してもなお宣言が残る（「ベースブランチ」の節）ときは、人間の文を消さずに `autopilot-base: develop` を頭に置く。
 * @param {string} body Issue 本文
 * @param {string} [defaultBase] 既定 base
 * @returns {string}
 */
function dropBaseDirective(body, defaultBase = DEFAULT_BASE_BRANCH) {
    const rest = String(body || '')
        .replace(/^<!--[ \t]*autopilot-base:[^\n]*?-->[ \t]*(?:\r?\n|$)?/gim, '')
        .replace(/^(<!--[ \t]*)?autopilot-base:.*?(-->.*)?(\r?\n|$)/gim,
            (m, open, close, eol) => (open ? `<!--${eol}` : '') + (close ? close + eol : ''))
        .replace(/^(?:[ \t]*\r?\n)+/, '');
    return parseBaseBranch(rest) ? `autopilot-base: ${defaultBase}\n\n${rest}` : rest;
}

/**
 * Issue 本文から `autopilot-after:` ディレクティブ（着手順の依存宣言）を抽出する（純粋関数）。
 *
 * `autopilot-after: #123` と宣言すると、その Issue（依存）が完了（GitHub closed または
 * Project Status が終端）するまで autopilot はこの Issue に着手しない。
 * `autopilot-base:` と同じく**行頭のみ**反応する（行頭 HTML コメントも可）。
 * 複数依存はカンマ/空白区切り（`autopilot-after: #12, #34`）、複数行の宣言も合算する。
 * `#` は省略可。重複は除去する。
 * @param {string} body Issue 本文
 * @returns {number[]} 依存 Issue 番号（宣言順・重複なし）
 */
function parseAfterIssues(body) {
    if (!body) return [];
    const out = [];
    const re = /^(?:<!--\s*)?autopilot-after:\s*([^\n]*)/gim;
    let m;
    while ((m = re.exec(body)) !== null) {
        for (const t of m[1].matchAll(/#?(\d+)/g)) out.push(Number(t[1]));
    }
    return [...new Set(out)];
}

/**
 * Issue 本文の取得に失敗したときに使うディレクティブを決める（純粋関数・#1309）。
 *
 * 「本文を取れなかった」と「ディレクティブが無い」を区別する（fail-closed）。空ディレクティブ
 * （`after: []`）へフォールバックすると、ネットが切れた tick で `autopilot-after` 待ちの Issue が
 * actionable になり、`autopilot-base` 指定の Issue が既定 base から作業を始めてしまう。
 * - 前回取得できたエントリがあれば、その内容を使う（`stale: true`）。
 * - 無ければ `unavailable: true` を返す。呼び出し側はその item を dispatch しない
 *   （{@link directivesBlockDispatch}）。
 * どちらも `at` を TTL 切れ（`now - ttlMs`）にして、次回の参照で取り直させる。
 * @param {object|undefined} cached 前回のエントリ（{base, after, assignee, at, unavailable?}）
 * @param {number} now ms epoch
 * @param {number} ttlMs キャッシュ TTL
 * @returns {{base: string|null, after: number[], assignee: string|null, at: number,
 *   stale?: boolean, unavailable?: boolean}}
 */
function directivesOnFetchFailure(cached, now, ttlMs) {
    const at = now - ttlMs;
    if (cached && !cached.unavailable) return { ...cached, at, stale: true };
    return { base: null, after: [], assignee: null, at, unavailable: true };
}

/**
 * ディレクティブが未確定（本文を一度も取れていない）ため dispatch してはいけないか（純粋関数・#1309）。
 * @param {object|undefined} entry getDirectives の戻り値
 * @returns {boolean}
 */
function directivesBlockDispatch(entry) {
    return !entry || Boolean(entry.unavailable);
}

/**
 * worker が終わったときに、本文のディレクティブのキャッシュを捨てる Issue（純粋関数・#3486）。
 * worker は本文を書きかえうる（triage が `autopilot-after:` を足す・decompose / release-check が
 * sub-issue の本文を書く）。キャッシュを TTL のあいだ使い続けると、書きかえる前の本文で着手を判定してしまう。
 * worker の Issue と、結果の `createdSubIssues`（正の整数だけ）を返す。
 * @param {number} issue worker の Issue
 * @param {object|null} result 結果ファイルの中身（読めなかったときは null）
 * @returns {number[]}
 */
function directiveIssuesToForget(issue, result) {
    const created = Array.isArray(result && result.createdSubIssues) ? result.createdSubIssues : [];
    // follow-up（#3785）は daemon が本文にディレクティブを書き足すので、これも取り直す
    const followUps = normalizeFollowUps(result).map((f) => f.number);
    const out = [issue];
    for (const n of [...created, ...followUps].map(Number)) {
        if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
    }
    return out;
}

/**
 * `autopilot-after:` の依存のうち、まだ完了していないものを返す（純粋関数）。
 * 完了 = GitHub で closed（closedSet に含まれる）または Project Status が終端
 * （{@link TERMINAL_STATUSES}）。Project にも closedSet にも見つからない依存は
 * 「まだ完了していない」と保守的に扱う（依存の消し忘れ・番号ミスを人間が気付ける）。
 * `closedOnly` に含まれる依存（🧱 infra の Issue）は **GitHub で closed のときだけ**完了とする。
 * infra は PR の merge で Project が Close になっても、prod へ出るのはその後の workflow なので、
 * 「prod デプロイ成功で workflow が閉じた」ことを完了の合図にする。
 * @param {number[]} after 依存 Issue 番号
 * @param {object} ctx { closedSet: Set<number>|number[], statusByIssue: {[issue]: string},
 *   closedOnly?: Set<number>|number[] }
 * @returns {number[]} 未完了の依存 Issue 番号
 */
function unresolvedAfterIssues(after, ctx = {}) {
    const closed = ctx.closedSet instanceof Set ? ctx.closedSet : new Set(ctx.closedSet || []);
    const closedOnly = ctx.closedOnly instanceof Set ? ctx.closedOnly : new Set(ctx.closedOnly || []);
    const statusByIssue = ctx.statusByIssue || {};
    return (after || []).filter((n) => {
        if (closed.has(n)) return false;
        if (closedOnly.has(n)) return true;
        return !TERMINAL_STATUSES.has(statusByIssue[n]);
    });
}

/**
 * おたがいを待つ輪（`autopilot-after` がたがいに、または回って自分に戻る）の中の相手を、待ちから外す（純粋関数・#6028）。
 * 輪のままにすると、どれも永久に始まらず、作業机にも出てこない。輪の外の相手は、これまでどおり待つ。
 * @param {number} issue
 * @param {Map<number, number[]>} graph Issue → まだ完了していない先行 Issue（輪を外す前のもの）
 * @returns {{waits:number[], loop:number[]}} waits = 待つ相手 / loop = 輪の中なので待たない相手
 */
function splitAfterLoop(issue, graph) {
    const reaches = (from) => {
        const seen = new Set([from]);
        for (const n of seen) {
            if (n === issue) return true;
            for (const m of graph.get(n) || []) seen.add(m);
        }
        return false;
    };
    const after = graph.get(issue) || [];
    const loop = after.filter(reaches);
    return { waits: after.filter((n) => !loop.includes(n)), loop };
}

/**
 * item が 🧱 infra の Issue か（純粋関数）。ラベルは Project の item-list が返す値を使う。
 * @param {object} item { labels?: string[] }
 * @returns {boolean}
 */
function isInfraItem(item) {
    return Boolean(item && (item.labels || []).includes(INFRA_LABEL));
}

/**
 * 🧱 infra の Issue 番号の集合（純粋関数）。`autopilot-after` 判定の closedOnly に渡す。
 * @param {object[]} items Project items
 * @returns {Set<number>}
 */
function infraIssueSet(items) {
    return new Set((items || []).filter(isInfraItem).map((it) => it.issue));
}

/**
 * 連携 PR の merge を検知したとき、GitHub の Issue も閉じるか（純粋関数）。
 * 🧱 infra の Issue は閉じない: merge の時点ではまだ prod に出ておらず、閉じると後続の GUI
 * Issue が動き出してしまう。prod デプロイが成功したら `Deploy Infra` workflow が閉じる。
 * @param {object} item { labels?: string[] }
 * @returns {boolean}
 */
function shouldCloseIssueOnMerge(item) {
    return !isInfraItem(item);
}

/**
 * merge / closed で Close に進めた Issue の worktree とローカルブランチを片付けてよいか（純粋関数・#1362）。
 *
 * daemon が無人で `git worktree remove --force` / `git branch -D` を撃つので、作業が失われうる
 * ときは消さない。判定できなかった事実（undefined）は安全側＝消さない。🧱 infra も対象
 * （GitHub の Issue を閉じないのとは別で、PR が merge されれば worktree は不要）。
 * @param {object} facts
 * @param {boolean} [facts.running] その Issue の worker が実行中か（`state.running`）
 * @param {boolean} [facts.dirty] `git status --porcelain` が空でないか（gitignore 済みは含まない）
 * @param {string|null} [facts.branch] worktree が checkout しているブランチ（detached なら null）
 * @param {boolean} [facts.mergedIntoBase] ブランチ先端が `origin/<base>` に含まれるか
 * @returns {{cleanup: boolean, reason: 'running'|'dirty'|'detached'|'not-merged'|null}}
 */
function shouldCleanupWorktree(facts = {}) {
    if (facts.running !== false) return { cleanup: false, reason: 'running' };
    if (facts.dirty !== false) return { cleanup: false, reason: 'dirty' };
    if (!facts.branch) return { cleanup: false, reason: 'detached' };
    if (facts.mergedIntoBase !== true) return { cleanup: false, reason: 'not-merged' };
    return { cleanup: true, reason: null };
}

/**
 * プロセスのコマンドラインが dev server（scratch-gui の `webpack serve` / `npm start`）かを判定する（純粋関数・#1381）。
 *
 * worker が UI 確認で起動した dev server は tmux を閉じても残り、8601 をふさいだり古いコードの UI を
 * 返したりする。止める対象を広げすぎないよう、`webpack serve` / `webpack-dev-server` / `npm [run] start`
 * だけを拾う（`webpack --mode production` のようなビルドや jest は含めない）。
 *
 * webpack-cli は `process.title = "webpack"` で自分のコマンドラインを `webpack` だけに書き換える。
 * `webpack serve` だけを探すと npm と sh だけが止まり、webpack のプロセスそのものは親を失って残る
 * （2.4 GB まで大きくなった・#2463）。だから引数の無い `webpack` も拾う。書き換えたあとはビルドと
 * 見分けられないが、止めるのは終わった worker の worktree に残ったものだけなので、ビルドでも残りとして止めてよい。
 * @param {string} cmd 引数を空白でつないだコマンドライン（`/proc/<pid>/cmdline` 相当）
 * @returns {boolean}
 */
function isDevServerCommand(cmd) {
    if (!cmd) return false;
    const s = String(cmd);
    return /^\s*webpack\s*$/.test(s)
        || /\bwebpack(?:\.js)?\s+serve\b/.test(s)
        || /\bwebpack-dev-server\b/.test(s)
        || /(?:^|[\s/])npm(?:-cli\.js)?\s+(?:run\s+)?start\b/.test(s);
}

/** worker が残すブラウザの実行ファイル名（Selenium の chromedriver・chromium、Playwright の headless_shell・#2463） */
const BROWSER_EXECUTABLES = new Set(['chromedriver', 'chromium', 'chromium-browser', 'headless_shell', 'chrome']);

/**
 * プロセスのコマンドラインがブラウザ（chromedriver・chromium・headless_shell）かを判定する（純粋関数・#2463）。
 *
 * integration テストや pw-check を途中で止めると、ブラウザが親を失って残り、作業場が消えたあとも
 * 動き続ける。実行ファイル（先頭の語）の名前だけで見て、引数にブラウザの名前が出るだけのもの
 * （`pgrep -af chromium` や jest）は含めない。
 * @param {string} cmd 引数を空白でつないだコマンドライン
 * @returns {boolean}
 */
function isBrowserCommand(cmd) {
    if (!cmd) return false;
    const exe = String(cmd).trim().split(/\s+/)[0] || '';
    return BROWSER_EXECUTABLES.has(exe.split('/').pop());
}

/**
 * worker が残しうるプロセスの種類を返す（純粋関数・#2463）。
 * @param {string} cmd
 * @returns {'dev-server'|'browser'|null}
 */
function leftoverKind(cmd) {
    if (isDevServerCommand(cmd)) return 'dev-server';
    if (isBrowserCommand(cmd)) return 'browser';
    return null;
}

/**
 * プロセスの cwd が autopilot の worktree（`<root>/issue-<N>` かその配下）なら Issue 番号を返す（純粋関数・#1381）。
 *
 * 止めてよいのは autopilot の worktree を cwd に持つプロセスだけ（main checkout や人間のものは止めない）。
 * cwd の dir が削除済みのとき Linux の `/proc/<pid>/cwd` は末尾に ` (deleted)` が付くので外して判定する。
 * @param {string} cwd プロセスの cwd
 * @param {string} worktreeRoot autopilot worktree の置き場所（`<main checkout>/.autopilot-worktrees`）
 * @returns {number|null}
 */
function worktreeIssueFromCwd(cwd, worktreeRoot) {
    if (!cwd || !worktreeRoot) return null;
    const root = String(worktreeRoot).replace(/\/+$/, '');
    if (!root) return null;
    const dir = String(cwd).replace(/ \(deleted\)$/, '');
    if (!dir.startsWith(`${root}/`)) return null;
    const m = dir.slice(root.length + 1).match(/^issue-(\d+)(?:\/|$)/);
    return m ? Number(m[1]) : null;
}

/**
 * 手元の dev server を動かしている Issue（純粋関数・#5567）。並列の計画で「重い」と数える。
 * 本文からの見立てが軽くても、webpack は 1 つで 2〜3 GB を使うため、実際に動いているもので決める。
 * @param {Array<{cwd: string, cmd: string}>|null} procs
 * @param {string} worktreeRoot
 * @returns {Set<number>}
 */
function devServerIssues(procs, worktreeRoot) {
    return new Set((procs || []).filter((p) => isWebpackServerProcess(p.cmd))
        .map((p) => worktreeIssueFromCwd(p.cwd, worktreeRoot)).filter((n) => n != null));
}

/**
 * worker が残した dev server とブラウザから止めるものを選ぶ（純粋関数・#1381・#2463）。
 * プロセスの列挙と停止は daemon 側。種類は {@link leftoverKind}。
 *
 * - `issues` を渡したとき（run の終了・worktree の削除）: その Issue の worktree のものだけ（reason=`target`）。
 * - `issues` が無いとき（tick の掃除）: cwd が消えた worktree のもの（`cwd-deleted`）と、終端 Issue の
 *   worktree のもの（`terminal-issue`）。
 * どちらの場合も、autopilot の worktree 外・dev server でもブラウザでもないもの・実行中の Issue・自分自身は止めない。
 * @param {Array<{pid: number, cwd: string, cwdDeleted?: boolean, cmd: string}>} procs
 * @param {object} opts
 * @param {string} opts.worktreeRoot
 * @param {number[]} [opts.issues] 対象 Issue（指定時はこれだけ）
 * @param {Iterable<number>} [opts.terminalIssues] Status が終端（Close / Done）の Issue
 * @param {Iterable<number>} [opts.runningIssues] worker が実行中の Issue
 * @param {number} [opts.selfPid]
 * @returns {Array<{pid: number, issue: number, cwd: string, kind: 'dev-server'|'browser',
 *   reason: 'target'|'cwd-deleted'|'terminal-issue'}>}
 */
function selectLeftoversToStop(procs, opts = {}) {
    if (!Array.isArray(procs) || !opts.worktreeRoot) return [];
    const targets = Array.isArray(opts.issues) ? new Set(opts.issues) : null;
    const terminal = new Set(opts.terminalIssues || []);
    const running = new Set(opts.runningIssues || []);
    const out = [];
    for (const p of procs) {
        const kind = p && p.pid !== opts.selfPid ? leftoverKind(p.cmd) : null;
        if (!kind) continue;
        const issue = worktreeIssueFromCwd(p.cwd, opts.worktreeRoot);
        if (issue == null || running.has(issue)) continue;
        let reason = null;
        if (targets) reason = targets.has(issue) ? 'target' : null;
        else if (p.cwdDeleted) reason = 'cwd-deleted';
        else if (terminal.has(issue)) reason = 'terminal-issue';
        if (reason) out.push({ pid: p.pid, issue, cwd: p.cwd, kind, reason });
    }
    return out;
}

/**
 * Issue 本文から `autopilot-assignee:` ディレクティブ（駆動担当の明示指定）を抽出する（純粋関数）。
 *
 * 複数 assignee の Issue は既定で assignee の辞書順先頭が単一オーナー（{@link itemOwner}）に
 * なるが、`autopilot-assignee: <login>` を本文に書くとそのオーナーを明示できる（#938）。
 * `autopilot-base:` / `autopilot-after:` と同じく**行頭のみ**反応する（行頭 HTML コメントも可）。
 * `@login` のように `@` 付きでも許容する。本文の**説明（最初のコメント）のみ**を渡す前提
 * （呼び出し側がコメント/PR 本文を渡さない）。
 * @param {string} body Issue 本文
 * @returns {string|null} 指定された GitHub login、無ければ null（Assignees に含まれるかの検証は
 *   {@link resolveOwner} 側で行う）
 */
function parseAssigneeDirective(body) {
    if (!body) return null;
    const m = body.match(/^(?:<!--\s*)?autopilot-assignee:\s*@?([A-Za-z0-9-]+)/im);
    return m ? m[1] : null;
}

/**
 * item の決定的なオーナー（駆動担当）を assignees と `autopilot-assignee:` ディレクティブから
 * 解決する（純粋関数）。
 *
 * directiveLogin が assignees のいずれかと一致（大文字小文字無視 — GitHub login は
 * 大文字小文字を区別しない）すればそれを採用し、一致しない/未指定なら**辞書順先頭**
 * （従来のタイブレーク）にフォールバックする。
 * @param {string[]} assignees
 * @param {string|null} [directiveLogin] `autopilot-assignee:` で指定された login
 * @returns {string|null} オーナーの GitHub login（元 assignees の表記のまま）、未 assign は null
 */
function resolveOwner(assignees, directiveLogin) {
    const list = assignees || [];
    if (!list.length) return null;
    if (directiveLogin) {
        const wanted = directiveLogin.toLowerCase();
        const hit = list.find((a) => String(a).toLowerCase() === wanted);
        if (hit) return hit;
    }
    return [...list].sort()[0];
}

/**
 * CLI コマンド名 → { skill, aiStatus }。
 * `skill` は **フェーズプロンプトのファイル basename**（`tools/autopilot/prompts/<skill>.md`）。
 * 以前は `.claude/skills/` の Skill だったが、開発者が誤ってスラッシュ起動するのを防ぐため
 * `tools/autopilot/prompts/` に移動し、Runner がそのファイルを読ませて実行する（Skill ではない）。
 */
const PHASE_BY_COMMAND = {
    triage: { skill: 'autopilot-triage', aiStatus: 'Triaging' },
    discuss: { skill: 'autopilot-discuss', aiStatus: 'Discussing' },
    understand: { skill: 'autopilot-understand', aiStatus: 'Understanding' },
    decompose: { skill: 'autopilot-decompose', aiStatus: 'Decomposing' },
    implement: { skill: 'autopilot-implement', aiStatus: 'Implementing' },
    review: { skill: 'autopilot-review', aiStatus: 'Self-Reviewing' },
    'address-review': { skill: 'autopilot-address-review', aiStatus: 'Addressing Comments' },
    verify: { skill: 'autopilot-verify', aiStatus: 'Running DoD' },
    // base とのコンフリクト解消（#1348）。ほかのフェーズと違い Status を動かさない「割り込み」で、
    // モニタのボタン（POST /resolve-conflict）か、着手時の base 追従のコンフリクトから起動する。
    // AI Status は実行中だけこの値にし、終わったら元に戻す（daemon の dispatchResolveConflict）。
    'resolve-conflict': { skill: 'autopilot-resolve-conflict', aiStatus: 'Resolving Conflicts' },
    // 分解済み EPIC（🧭 トラッカー）のリリース確認（#2430）。子が全部済んだら daemon が AI Status を
    // Release Check にし、このフェーズが確認の観点をまとめる / 人間の確認の結果を受ける（release-check.js）。
    'release-check': { skill: 'autopilot-release-check', aiStatus: 'Release Check' },
};

/**
 * AI Status → CLI コマンド名の逆引き（#953）。孤児 worker 復帰で、in-flight の AI Status
 * （dispatch が着手時に設定する {@link PHASE_BY_COMMAND}.aiStatus）から再開すべきフェーズを
 * 引くために使う。{@link PHASE_BY_COMMAND} から機械的に導出するので追加漏れが起きない。
 */
const PHASE_BY_AI_STATUS = Object.fromEntries(
    Object.entries(PHASE_BY_COMMAND).map(([command, meta]) => [meta.aiStatus, command]),
);

/**
 * In Progress のとき「worker が実行中であるべき」実作業系 AI Status → 再開フェーズ（#995）。
 *
 * これらは dispatch が worker 起動時に設定する状態で、`phaseForItem` が（Self-Reviewing の
 * happy-path を除き）出口を持たない。worker が異常終了・daemon 再起動・**Blocked マーキングの
 * 一時失敗**（#972）で消えると、Status=In Progress / AI Status=実作業系 のまま（🙋 HITL 残渣が
 * 付くこともある）誰も再 dispatch せずストールする。`selectStalledInFlightItems` が「worker 不在」
 * を根拠にこの表から再開フェーズを引き、daemon が対応フェーズへ再ディスパッチする。
 *
 * 人間の判断待ち HITL（Triaging / Decomposing / Discussing / Awaiting Continuation / EPIC
 * Decomposed）とはこの **AI Status 集合そのもの** で区別できる（実作業系 AI Status は dispatch の
 * みが設定し、人間はゲート/resting 系 AI Status で待つ）。だからこの集合に入る item の HITL は
 * 「人間の番」ではなく異常終了の残渣とみなして自動再開してよい（Issue #995 の設計判断）。
 * 実作業系フェーズが意図して hitl で終えた場合は {@link applyResult} が Blocked へ回すので、
 * この集合に残らない（#1310）。
 *
 * `Creating PR` は {@link PHASE_BY_COMMAND} に対応コマンドが無い（AI Status option のみ）ため
 * 個別に implement へ写像する。それ以外は {@link PHASE_BY_AI_STATUS} と同じ写像。
 */
const IN_FLIGHT_WORK_PHASE_BY_AI_STATUS = {
    Understanding: 'understand',
    Implementing: 'implement',
    'Creating PR': 'implement',
    'Self-Reviewing': 'review',
    'Addressing Comments': 'address-review',
    'Running DoD': 'verify',
};

/** 小さな PR の画面を、AI がまだ撮っていない DoD か（screen-sort.js の planShot が置く・#6118） */
const isShotWaiting = (item) => item.status === 'DoD' && item.aiStatus === PHASE_BY_COMMAND.verify.aiStatus;

/** {@link IN_FLIGHT_WORK_PHASE_BY_AI_STATUS} の再開フェーズ集合（hitl 結果の Blocked 振り分け・#1310） */
const IN_FLIGHT_WORK_PHASES = new Set(Object.values(IN_FLIGHT_WORK_PHASE_BY_AI_STATUS));

/** フェーズプロンプトファイルの配置ディレクトリ（worktree/repo 内の相対パス） */
const PROMPT_DIR = 'tools/autopilot/prompts';

/**
 * Runner が対話 Claude に送る起動メッセージを組み立てる（純粋関数）。
 * Skill のスラッシュコマンドではなく、**プロンプトファイルを Read して従わせる**指示にする
 * （プロンプトは Skill ではないので `/autopilot-*` は存在しない）。対象 Issue は env の
 * `AUTOPILOT_ISSUE` にも入るが、確実性のためメッセージにも番号を含める。
 * @param {string} skill プロンプト basename（例 'autopilot-triage'）
 * @param {number|string} issue 対象 Issue 番号
 * @param {string} [promptDir] プロンプト配置ディレクトリ。daemon は起動時スナップショットの
 *   絶対パスを渡す（checkout のブランチ切り替えに非依存）。省略時は worktree 内の相対パス。
 * @returns {string} 送信メッセージ
 */
function phasePromptCommand(skill, issue, promptDir = PROMPT_DIR, opts = {}) {
    const base = `${promptDir}/${skill}.md を Read して、その手順に厳密に従ってください。` +
        `対象 Issue は AUTOPILOT_ISSUE=${issue} です。`;
    // モニターで人間が答えた質問があれば、その答えのファイル（AUTOPILOT_ANSWERS_FILE）を先に読ませる。
    // 1 行で送る（send-keys で改行すると途中で送信されるため、答えの本文はファイルに置く）。
    if (!opts.answersFile) return base;
    return `${base}人間がモニターで質問に答えています。先に ${opts.answersFile} を Read し、その答えに従ってください。`;
}

/**
 * Blocked を人間が開いたときに、元の実作業系フェーズへ戻すか（純粋関数・#3596）。
 * 実作業系フェーズ（implement など）の hitl は Status=Blocked にし、AI Status を実作業のまま残す
 * （{@link applyResult}・#1310）。人間がモニターの「答えて先へ進める」「AI に任せる」で開いた
 * （`ctx.monitorReleased`）ときは、答えを受けて元のフェーズを続ける。ラベルを外しただけのとき
 * （run の失敗・stall の Blocked と見分けられない）は null を返し、従来どおり triage / address-review に回す。
 * 質問に GitHub のコメントで答えて 🙋 を外したときも、daemon が同じ印を立てる（github-answers-io.js の `resumeAnswered`・#6122）。
 * @param {object} item { status, aiStatus }
 * @param {object} [ctx] { monitorReleased }
 * @returns {string|null} 戻るフェーズ。戻さないときは null
 */
function blockedResumePhase(item, ctx = {}) {
    if (!item || item.status !== 'Blocked' || !ctx.monitorReleased) return null;
    return IN_FLIGHT_WORK_PHASE_BY_AI_STATUS[item.aiStatus] || null;
}

/**
 * Sprint Backlog より先へ進んでいた（実作業の AI Status が残る）AI Status。understand は Sprint Backlog の
 * 前の段なので入れない（{@link keepSprintBacklogIntents}）。
 */
const POST_SPRINT_BACKLOG_AI_STATUSES = new Set(
    Object.keys(IN_FLIGHT_WORK_PHASE_BY_AI_STATUS).filter((s) => s !== 'Understanding'),
);

/**
 * 実作業の Blocked から戻った triage が、Status を Backlog へ下げるのを Sprint Backlog に留める
 * （純粋関数・#3596）。Blocked の前に implement などが走っていた Issue は、人間が Sprint Backlog に置いたもの。
 * triage は元の Status を知らないので、ここで AI が下げないようにする（人間が置いた Sprint Backlog を AI が下げない）。
 * 対象外（triage 以外・Blocked 以外・実作業でない AI Status・Backlog 以外の Status）は intents をそのまま返す。
 * @param {Array<{field:string, value:(string|null)}>} intents
 * @param {{phase?:string, priorStatus?:(string|null), priorAiStatus?:(string|null)}} ctx 着手前の item の値
 * @returns {Array<{field:string, value:(string|null)}>}
 */
function keepSprintBacklogIntents(intents, ctx = {}) {
    if (!Array.isArray(intents)) return intents;
    if (ctx.phase !== 'triage' || ctx.priorStatus !== 'Blocked') return intents;
    if (!POST_SPRINT_BACKLOG_AI_STATUSES.has(ctx.priorAiStatus)) return intents;
    return intents.map((i) => (i.field === 'Status' && i.value === 'Backlog' ? { field: 'Status', value: 'Sprint Backlog' } : i));
}

/**
 * 新しい Issue の triage が「やる（Backlog）」で終わり、EPIC の子なら Sprint Backlog へ進めるかを見る対象か
 * （純粋関数）。親を読む前に絞るために使う（{@link startEpicChildIntents}）。
 * 相談（Discussing）・EPIC と判定・Backlog 以外の提案・一度始めた Issue は対象外。
 * @param {object} result 検証済み結果
 * @param {string|null} priorStatus 着手前の Status（無ければ New Item）
 * @returns {boolean}
 */
function mayStartEpicChild(result, priorStatus) {
    return Boolean(result) && result.phase === 'triage' && result.signal === 'done'
        && result.nextStatus === 'Backlog' && result.nextAiStatus == null && result.kind !== 'EPIC'
        && (!priorStatus || priorStatus === 'New Item');
}

/**
 * 走っている EPIC の子を、triage が Backlog に置いて止めるのを Sprint Backlog に進める（純粋関数）。
 *
 * decompose の worker は子を担当つきで作るので、daemon が Status を書く（{@link subIssueSetupIntents}）前の
 * 短いあいだに、tick が子を New Item と見て triage を始めることがある。そうなると分解の側は Status を書かず、
 * triage の結果が残る。topic 宛ての子は EPIC の流れとして triage が Sprint Backlog を返すが、develop 宛ての
 * `🧱 infra` の子は返さず、Backlog・🙋 なし（だれの番でもない）で止まる。待っている兄弟も全部止まる。
 * 親が In Progress の EPIC（分解の途中・分解済み）のときだけ進める。始めていない・止めた EPIC の子は進めない。
 * @param {Array<{field:string, value:(string|null)}>} intents
 * @param {object} result 検証済み結果
 * @param {{priorStatus?:(string|null), parent?:({status:(string|null), kind:(string|null)}|null)}} ctx
 * @returns {Array<{field:string, value:(string|null)}>}
 */
function startEpicChildIntents(intents, result, ctx = {}) {
    if (!Array.isArray(intents) || !mayStartEpicChild(result, ctx.priorStatus)) return intents;
    const parent = ctx.parent;
    if (!parent || parent.kind !== 'EPIC' || parent.status !== 'In Progress') return intents;
    return intents.map((i) => (i.field === 'Status' && i.value === 'Backlog' ? { field: 'Status', value: 'Sprint Backlog' } : i));
}

/**
 * 結果ペイロードを Project フィールドの設定意図に変換する。
 * 値が null のものは「クリア」を意味する。単一ライター原則: 実際の書き込みは
 * daemon/CLI が行う（スキルは書かない）。
 *
 * checkpoint（{@link isCheckpointResult}・EPIC #906）は専用の分岐を持たない。
 * `signal:'hitl'` + `nextAiStatus:'Awaiting Continuation'` として届くので、下の hitl 分岐が
 * そのまま AI Status を設定する（Status は nextStatus が無ければ変更しない = In Progress 維持）。
 *
 * 実作業系フェーズ（{@link IN_FLIGHT_WORK_PHASES}）が nextStatus / nextAiStatus なしの hitl で
 * 終えたときは Status=Blocked にする（#1310）。In Progress / 実作業系 AI Status のままだと
 * stalled 復帰の対象になり、人間の返事を待たず再ディスパッチが繰り返されるため。
 * @param {object} result 検証済み結果ペイロード
 * @returns {Array<{field: string, value: string|null}>}
 */
function applyResult(result) {
    const intents = [];
    const set = (field, value) => intents.push({ field, value });

    // HITL は Project フィールドではなく 🙋 ラベルで表現する（#813）。よって applyResult は
    // HITL 意図を返さない。HITL の希望は {@link hitlDesireFromResult} が結果から導き、
    // daemon が face sync（ラベル付与/除去）として反映する（単一ライター）。
    if (result.signal === 'done') {
        if (result.nextStatus !== undefined) set('Status', result.nextStatus);
        // 完了時は AI Status をクリア（明示指定があればそれを使う）
        set('AI Status', result.nextAiStatus != null ? result.nextAiStatus : null);
        if (result.size != null) set('Size', result.size);
        if (result.kind != null) set('Kind', result.kind);
    } else if (result.signal === 'hitl') {
        if (result.nextStatus != null) set('Status', result.nextStatus);
        else if (result.nextAiStatus == null && IN_FLIGHT_WORK_PHASES.has(result.phase)) {
            // 実作業系フェーズの判断待ちを In Progress / 実作業系 AI Status のまま残すと、
            // selectStalledInFlightItems が「止まった worker」とみなして毎 tick 起動し直す（#1310）。
            // 人間ゲートの Blocked へ回し、🙋 を外したら triage / address-review で再開させる。
            set('Status', 'Blocked');
        }
        if (result.nextAiStatus != null) set('AI Status', result.nextAiStatus);
    } else if (result.signal === 'error') {
        set('Status', 'Blocked');
    }
    return intents;
}

/**
 * decompose が新規作成した leaf sub-issue に設定する既定 Project フィールドの意図を導く
 * （純粋関数・#914）。Status は既定 `Sprint Backlog`、Kind は leaf 固定の `Issue`、Size は
 * 分解案の size があれば設定する。**既に値が入っているフィールドは上書きしない**（冪等 —
 * 人間が後で手動調整した値を decompose の再実行で潰さない）。
 * @param {string|null} size 分解案で決めた size（'small'|'middle'|'large'）。無ければ Size は設定しない。
 * @param {{status?: string|null, kind?: string|null, size?: string|null}} existing
 *   対象 sub-issue の現在のフィールド値（未設定は null/undefined）
 * @returns {Array<{field: string, value: string}>}
 */
function subIssueSetupIntents(size, existing = {}) {
    const intents = [];
    if (!existing.status) intents.push({ field: 'Status', value: 'Sprint Backlog' });
    if (!existing.kind) intents.push({ field: 'Kind', value: 'Issue' });
    if (size && !existing.size) intents.push({ field: 'Size', value: size });
    return intents;
}

/**
 * follow-up の Issue（レビューで見送った指摘などから worker が作った Issue）の扱い（#3785）。
 * - `autopilot`: 既定。Sprint Backlog・🙋 なし（autopilot がそのまま着手する）
 * - `ask`: 仕様・方針の選択や画面のモックアップが要る。Sprint Backlog + 🙋 + 質問（モニターで答えると着手）
 * - `human-task`: 人間しかできない作業。Backlog + 🙋（human-wait.md の「人間がする作業」）
 * - `epic`: 「<EPIC> のフォローアップ」の EPIC そのもの（`tools/autopilot/bin/epic-followup` が作る・#3905）。
 *   Kind=EPIC・Backlog・AI Status=EPIC Decomposed・🙋（human-wait.md の「止めた分解済みの EPIC」）。いつ始めるかは
 *   人間が決める（人間の決め・2026-12-30）。始めるときに人間が In Progress へ動かす
 * どれも Project #4 には入れる（入れずにたまって誰も見なくなった・#3785）。
 */
const FOLLOW_UP_MODES = Object.freeze(['autopilot', 'ask', 'human-task', 'epic', 'deferred']);
/** follow-up の Size の既定（worker の見立てが無いとき） */
const DEFAULT_FOLLOW_UP_SIZE = 'small';

/**
 * 結果の `followUps` を取りこむ形にそろえる（純粋関数・#3785）。正の整数の番号だけを残し、
 * 同じ番号は先のものを残す。親（結果の issue）自身は除く。mode が無ければ `autopilot`。
 * 形の検証は contract.js が済ませている前提だが、壊れた要素は黙って捨てる（取りこみを止めない）。
 * @param {object|null} result 結果ファイルの中身
 * @returns {Array<{number:number, mode:string, size:(string|null), sameCode:(boolean|null),
 *   questions:(Array|null), reason:(string|null)}>}
 */
function normalizeFollowUps(result) {
    const list = Array.isArray(result && result.followUps) ? result.followUps : [];
    const parent = Number(result && result.issue);
    const out = [];
    for (const f of list) {
        if (!f || typeof f !== 'object') continue;
        const number = Number(f.number);
        if (!Number.isInteger(number) || number <= 0 || number === parent) continue;
        if (out.some((o) => o.number === number)) continue;
        out.push({
            number,
            mode: FOLLOW_UP_MODES.includes(f.mode) ? f.mode : 'autopilot',
            size: typeof f.size === 'string' ? f.size : null,
            sameCode: typeof f.sameCode === 'boolean' ? f.sameCode : null,
            questions: Array.isArray(f.questions) && f.questions.length ? f.questions : null,
            reason: typeof f.reason === 'string' && f.reason.trim() ? f.reason : null,
        });
    }
    return out;
}

/**
 * follow-up の Issue を Project に入れる計画（純粋関数・#3785）。daemon が Project のフィールド・ラベル・
 * 担当・本文のディレクティブを書く（Project と 🙋 の単一ライターは daemon）。
 *
 * - フィールド: Status = Sprint Backlog（`human-task` は Backlog）・Kind = Issue・Size = worker の見立て（無ければ small）。
 *   既に値が入っているフィールドは上書きしない（人間が動かしたものを戻さない）。
 * - base: 親の base が topic（`topic/...`）で、その topic がまだあれば（`topicExists` が false でなければ）
 *   同じ `autopilot-base:` を書く。消えていれば develop 宛て（書かない）。🧱 infra は topic 宛てにしない（infra-first）。
 * - after: 親の PR がまだ開いていて、同じコードに触る（`sameCode` が false でない）なら `autopilot-after: #<親>`。
 *   `human-task` は人間がする作業なので書かない。
 * - 本文に既にディレクティブがあれば足さない（worker が書いたもの・2 回目の取りこみ）。`autopilot-after:` は、親でない
 *   番号でも 1 つあれば足さない（フォローアップの EPIC の子は元の EPIC を待つ・#3905）。
 * - `epic`（フォローアップの EPIC そのもの）: Backlog・Kind=EPIC・AI Status=EPIC Decomposed・🙋。base / after は書かない。
 *   はじめて入れるときだけ、列「段階」と「EPIC なに待ち」（`display`。人間に見せるだけ）も書く。
 * - `deferred`（レビューから後続の EPIC へ出したもの・#5391）: Icebox・🙋 なし。後続の EPIC を始めるときにまとめて合意する
 *   （1 件ずつ 🙋 にすると、人間の確認が後続の側に移るだけになる）。
 * - 🙋: `ask` と `human-task` だけ。🤖 autopilot はいつも付ける。担当は誰も付いていなければ daemon の担当。
 * @param {object} followUp {@link normalizeFollowUps} の 1 件
 * @param {object} ctx { parentIssue, originEpic (epic のときの元の EPIC), parentBase, defaultBase, topicExists (true|false|null=分からない),
 *   parentPrOpen, body, labels, assignees, existing: {status, kind, size}, assignee }
 * @returns {{intents:Array, addLabels:string[], addAssignees:string[], bodyPrefix:(string|null),
 *   base:(string|null), after:(number|null), hitl:boolean, questions:(Array|null), reason:(string|null),
 *   display:Array<{field:string, value:string}>}}
 */
function followUpEnrollPlan(followUp, ctx = {}) {
    const mode = FOLLOW_UP_MODES.includes(followUp.mode) ? followUp.mode : 'autopilot';
    const existing = ctx.existing || {};
    const labels = Array.isArray(ctx.labels) ? ctx.labels : [];
    const assignees = Array.isArray(ctx.assignees) ? ctx.assignees : [];
    const body = typeof ctx.body === 'string' ? ctx.body : '';
    const defaultBase = ctx.defaultBase || DEFAULT_BASE_BRANCH;

    const intents = [];
    if (mode === 'epic') {
        // フォローアップの EPIC（#3905）。子は道具が sub-issue にするので、分解済みの EPIC の形で入れる。
        // 着手の時期は決まっていないので Backlog（In Progress は人間との相談が済んだ EPIC だけ）
        if (!existing.status) intents.push({ field: 'Status', value: 'Backlog' });
        if (!existing.kind) intents.push({ field: 'Kind', value: 'EPIC' });
        if (!existing.status && !existing.aiStatus) intents.push({ field: 'AI Status', value: 'EPIC Decomposed' });
    } else {
        if (!existing.status) intents.push({ field: 'Status', value: { 'human-task': 'Backlog', deferred: 'Icebox' }[mode] || 'Sprint Backlog' });
        if (!existing.kind) intents.push({ field: 'Kind', value: 'Issue' });
        if (!existing.size) intents.push({ field: 'Size', value: followUp.size || DEFAULT_FOLLOW_UP_SIZE });
    }

    // 後続の EPIC は、Project にもう入っていれば 🙋 を付け直さない（始めるために人間が外した 🙋 を戻さない・#5391）
    const hitl = mode !== 'autopilot' && mode !== 'deferred' && !(mode === 'epic' && existing.status);
    const addLabels = [];
    if (!labels.includes(AUTOPILOT_LABEL)) addLabels.push(AUTOPILOT_LABEL);
    if (hitl && !labels.includes(HITL_LABEL)) addLabels.push(HITL_LABEL);
    const addAssignees = !assignees.length && ctx.assignee ? [ctx.assignee] : [];

    const lines = [];
    let base = parseBaseBranch(body);
    if (!base && mode !== 'epic') {
        const parentBase = ctx.parentBase;
        const topicParent = typeof parentBase === 'string' && parentBase.startsWith('topic/') && parentBase !== defaultBase;
        if (topicParent && ctx.topicExists !== false && !labels.includes(INFRA_LABEL)) {
            base = parentBase;
            lines.push(`autopilot-base: ${base}`);
        }
    }
    let after = null;
    const parentIssue = Number(ctx.parentIssue);
    const declaredAfter = parseAfterIssues(body);
    if (declaredAfter.includes(parentIssue)) {
        after = parentIssue;
    } else if (declaredAfter.length) {
        // 本文に別の待ち先がある（フォローアップの EPIC の子は元の EPIC を待つ・#3905）。worker が決めたものを残す
    } else if (mode !== 'human-task' && mode !== 'epic' && ctx.parentPrOpen && followUp.sameCode !== false
        && Number.isInteger(parentIssue) && parentIssue > 0) {
        after = parentIssue;
        lines.push(`autopilot-after: #${parentIssue}`);
    }
    return {
        intents,
        addLabels,
        addAssignees,
        bodyPrefix: lines.length ? lines.join('\n') : null,
        base: base || null,
        after,
        hitl,
        questions: mode === 'ask' ? (followUp.questions || null) : null,
        reason: followUp.reason || null,
        display: mode === 'epic' && !existing.status ? [
            { field: EPIC_STAGE_FIELD, value: EPIC_STAGE_NOT_READY },
            {
                field: EPIC_WAIT_FIELD,
                value: `${ctx.originEpic ? `#${ctx.originEpic} ` : '元の EPIC '}が本番に出るのを待つ。そのあと、分け方を人間と相談する`,
            },
        ] : [],
    };
}

/**
 * 結果から「完了後に人間の番（HITL）になるか」を導く（純粋関数・#813）。
 * done は result.hitl の真偽、hitl / error は常に人間の番（true）。
 * daemon はこの真偽を face sync に渡し、🙋 ラベルの付与/除去を決める。
 * checkpoint（{@link isCheckpointResult}）は signal='hitl' として届くため、この関数は追加の
 * 分岐なしで「常に HITL」（EPIC #906 の設計判断）を自然に満たす。
 * @param {object} result 検証済み結果ペイロード
 * @returns {boolean}
 */
function hitlDesireFromResult(result) {
    if (!result) return false;
    if (result.signal === 'done') return Boolean(result.hitl);
    // signal=hitl / error は人間の対応待ち
    return result.signal === 'hitl' || result.signal === 'error';
}

/**
 * HITL の解除判定（OR セマンティクス・#813 でラベル一本化）。
 *
 * HITL は 🙋 ラベルで表現され、Issue と PR の両面に投影される。人間が両方を外すのは
 * 二重管理で大変なので、**適用される signal のいずれか1つでも No（ラベル除去）になったら
 * 処理を進める**。逆に「人間に渡す（set）」ときは daemon が両面に一括でラベルを付与する。
 *
 * @param {object} signals 各面の "まだ人間待ちか"。true=ラベルあり / false=除去 / undefined=非適用
 * @param {boolean} [signals.issueLabel] Issue に `🙋 HITL` ラベルが付いているか
 * @param {boolean} [signals.prLabel] PR に `🙋 HITL` ラベルが付いているか（PR 無しは undefined）
 * @returns {boolean} 解除されたら true（autopilot は処理を進める）
 */
function isHitlReleased(signals) {
    const applicable = [signals.issueLabel, signals.prLabel].filter((v) => v !== undefined);
    return applicable.some((v) => v === false);
}

/**
 * 時刻値（ms epoch または ISO 文字列）を ms に正規化する（純粋関数）。不正・欠損は 0。
 * @param {number|string|null|undefined} t
 * @returns {number}
 */
function toMs(t) {
    if (typeof t === 'number' && Number.isFinite(t)) return t;
    if (typeof t === 'string') {
        const ms = Date.parse(t);
        return Number.isNaN(ms) ? 0 : ms;
    }
    return 0;
}

/**
 * address-review が対応した Request changes レビューを記録するマーカー。対応のまとめコメントの
 * 先頭に `<!-- autopilot-address-review handled-reviews=<id,id> -->` として埋める。
 *
 * 人間ゲートはラベル（🙋）でしか開かないので、開いたときに「どのレビューをまだ対応して
 * いないか」を address-review 自身が判定する。時刻の watermark ではなくレビュー ID を残す
 * ので、daemon の再起動やコメントの前後関係に左右されず、同じレビューに二重対応しない。
 */
// ID の一覧の空白は以前の形でも受けていたので、いまも受ける（`1, 2` と書かれたマーカーを無視しない）
const ADDRESS_REVIEW_MARKER_RE =
    /<!--\s*autopilot-address-review\s+handled-reviews=([\d,\s]*?)(?:\s*handled-instructions=([\d,\s]*?))?\s*-->/g;

/** ID の配列を「正の整数・重複なし」にそろえる（内部用） */
function uniquePositiveIds(ids) {
    return [...new Set((ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

/**
 * 対応した Request changes レビューの ID（と、対応したモニターの指示コメントの ID・#2415）から
 * マーカーを作る（純粋関数）。指示コメントが無ければ従来の形のまま（後方互換）。
 * @param {Array<number|string>} reviewIds
 * @param {Array<number|string>} [instructionIds] {@link selectMonitorInstructions} で選んだコメントの ID
 * @returns {string}
 */
function addressReviewMarker(reviewIds, instructionIds) {
    const ids = uniquePositiveIds(reviewIds);
    const ins = uniquePositiveIds(instructionIds);
    const tail = ins.length ? ` handled-instructions=${ins.join(',')}` : '';
    return `<!-- autopilot-address-review handled-reviews=${ids.join(',')}${tail} -->`;
}

/** マーカーの n 番目の捕捉（1 = レビュー、2 = 指示コメント）の ID を集める（内部用） */
function collectHandledIds(comments, group) {
    const out = new Set();
    for (const c of comments || []) {
        // autopilot の Bot の目印だけを見る（外部の人の偽の「対応済み」で指示を消させない・#2900）
        if (!isAutopilotMarkerComment(c)) continue;
        const body = (c && c.body) || '';
        for (const m of body.matchAll(ADDRESS_REVIEW_MARKER_RE)) {
            for (const id of String(m[group] || '').split(',')) {
                const n = Number(id.trim());
                if (Number.isInteger(n) && n > 0) out.add(n);
            }
        }
    }
    return out;
}

/**
 * PR のコメント群から、対応済みの Request changes レビュー ID を集める（純粋関数）。
 * @param {Array<{body?: string}>} comments PR の会話コメント（REST の issue comments）
 * @returns {Set<number>}
 */
function handledReviewIds(comments) {
    return collectHandledIds(comments, 1);
}

/**
 * PR のコメント群から、対応済みのモニターの指示コメントの ID を集める（純粋関数・#2415）。
 * @param {Array<{body?: string}>} comments
 * @returns {Set<number>}
 */
function handledInstructionIds(comments) {
    return collectHandledIds(comments, 2);
}

/**
 * モニターの「AI に直してもらう」で人間が書いた指示を、daemon が Bot で PR に残すコメントの目印（#2415）。
 * Bot は自分の PR に Request changes を出せないので、レビューではなく目印付きのコメントにする。
 * 人間がふつうに書いたコメントは指示として扱わない（目印付き・Bot 名義だけ）。
 */
const MONITOR_INSTRUCTION_MARKER = '<!-- autopilot-monitor-instruction -->';

/** 指示の文の上限（GitHub のコメントの上限よりずっと小さく。長い指示は Request changes で） */
const MAX_MONITOR_INSTRUCTION = 4000;

/**
 * コメントがモニターの指示コメントか（純粋関数・#2415）。目印があり、書いたのが autopilot の Bot であること
 * （書いた人の無いもの・ほかの bot のものは指示にしない・#2900）。
 * @param {{body?:string, user?:object}} comment
 * @returns {boolean}
 */
function isMonitorInstructionComment(comment) {
    if (!comment || !String(comment.body || '').includes(MONITOR_INSTRUCTION_MARKER)) return false;
    return isAutopilotBot(comment.user);
}

/**
 * 指示コメントの本文から、人間が書いた指示の文だけを取り出す（純粋関数・#2415）。
 * {@link renderMonitorInstructionComment} の逆（崩した目印も戻し、AI と画面には書いたとおりの文を渡す・#6106）。
 * @param {string} body
 * @returns {string}
 */
function monitorInstructionText(body) {
    const s = String(body || '');
    const i = s.indexOf(MONITOR_INSTRUCTION_MARKER);
    if (i < 0) return '';
    const rest = s.slice(i + MONITOR_INSTRUCTION_MARKER.length).replace(/^\s*\n/, '');
    // 2 行目は「モニターから <login> の指示」の見出し、その下の空行のあとが本文
    return rest.replace(/^[^\n]*\n\n?/, '').trim().split('&lt;!--').join('<!--');
}

/**
 * モニターの指示コメントの本文（純粋関数・#2415）。Bot 名義なので、誰の指示かを本文に書く。
 * @param {{text:string, login?:(string|null)}} p
 * @returns {string}
 */
function renderMonitorInstructionComment({ text, login }) {
    const who = login ? `@${String(login).replace(/^@/, '')}` : '人間';
    return [
        MONITOR_INSTRUCTION_MARKER,
        // `@` は通知が飛ぶのでコードにする
        `🖥️ モニターから ${login ? '`' + who + '`' : who} の指示（autopilot が代わりに投稿しています）`,
        '',
        escapeMarkers(text || '').trim(),
    ].join('\n');
}

/**
 * address-review が対応するモニターの指示コメントを選ぶ（純粋関数・#2415）。
 * {@link selectRequestedReviews} と同じく、対応済みかはまとめコメントのマーカー
 * （{@link addressReviewMarker} の handled-instructions）で見る（時刻や daemon の状態ファイルは使わない・I5）。
 * @param {Array<{id:(number|string), body?:string, user?:object, created_at?:string}>} comments PR の会話コメント
 * @returns {Array<object>} created_at の古い順（無ければ渡された順）
 */
function selectMonitorInstructions(comments) {
    const handled = handledInstructionIds(comments);
    return (comments || [])
        .map((c, i) => ({ c, i }))
        .filter(({ c }) => isMonitorInstructionComment(c) && !handled.has(Number(c.id)))
        .sort((a, b) => (toMs(a.c.created_at) - toMs(b.c.created_at)) || (a.i - b.i))
        .map(({ c }) => c);
}

/**
 * `POST /delegate` の指示つきの body を検証する（純粋関数・#2415）。`instruction` が無ければ従来の
 * 「AI に任せる」（null）。あれば空白だけ・長すぎるものを断る。
 * @param {object} body
 * @returns {{ok:boolean, error?:string, instruction?:(string|null)}}
 */
function normalizeDelegateInstruction(body) {
    if (!body || body.instruction === undefined || body.instruction === null) return { ok: true, instruction: null };
    if (typeof body.instruction !== 'string') return { ok: false, error: 'instruction must be a string' };
    const text = body.instruction.replace(/\r\n?/g, '\n').trim();
    if (!text) return { ok: false, error: 'instruction is empty' };
    if (text.length > MAX_MONITOR_INSTRUCTION) return { ok: false, error: `instruction is too long (max ${MAX_MONITOR_INSTRUCTION})` };
    return { ok: true, instruction: text };
}

/**
 * 指示コメントを投稿するか（純粋関数・#2415）。押し直し（🙋 を外すのに失敗したなど）で同じ指示を
 * 二重に書かないよう、まだ対応していない指示コメントに同じ文があれば書かない。
 * @param {Array<object>} comments PR の会話コメント
 * @param {string} text 指示の文（{@link normalizeDelegateInstruction} 済み）
 * @returns {{action:'post'|'skip', existingId?:(number|string)}}
 */
function planMonitorInstructionPost(comments, text) {
    const same = selectMonitorInstructions(comments).find((c) => escapeMarkers(monitorInstructionText(c.body)) === escapeMarkers(text || '').trim());
    return same ? { action: 'skip', existingId: same.id } : { action: 'post' };
}

/**
 * board item の PR から、指摘と指示を扱う PR（開いているもの）を選ぶ（純粋関数・#2415）。
 * @param {Array<{number:number, state?:string}>} prs
 * @returns {number|null}
 */
function openPrNumber(prs) {
    const p = (prs || []).find((x) => x && x.state !== 'MERGED' && x.state !== 'CLOSED');
    return p ? p.number : null;
}

/** REST のユーザーが bot か（GitHub App / `[bot]` 接尾辞） */
function isBotUser(user) {
    if (!user) return true;
    return user.type === 'Bot' || String(user.login || '').endsWith('[bot]');
}

/**
 * autopilot の Bot の login の既定（#2900）。目印つきのコメントは、この Bot が書いたものだけを読む。
 * REST は `<slug>[bot]`、GraphQL の author は `<slug>` なので、比べるときは `[bot]` を外す。
 * 実際に比べる値は {@link getAutopilotBot}（env `AUTOPILOT_BOT_LOGIN`・daemon が Bot の設定から決め直す・#2911）。
 */
const AUTOPILOT_BOT_LOGIN = 'smalruby3-editor-bot[bot]';

/**
 * autopilot の Bot の数値の id（REST の `user.id`・GraphQL の `databaseId`）。login の名前だけだと、
 * 同じ名前の User（`smalruby3-editor-bot`）を取った外部の人が Bot になりすませるので、id が分かるときは id でも固定する（#2900）。
 */
const AUTOPILOT_BOT_ID = 297607354;

/** GitHub App の slug の形（英数字とハイフン。先頭は英数字・#2911） */
const BOT_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,99}$/;

/**
 * Bot の login を `<slug>[bot]` の形にそろえる（純粋関数・#2911）。slug だけでも `<slug>[bot]` でもよい。
 * おかしな形（空・空白・スラッシュ・`[bot]` だけ）は null。
 * @param {*} login
 * @returns {string|null}
 */
function normalizeBotLogin(login) {
    if (typeof login !== 'string') return null;
    const slug = login.trim().replace(/\[bot\]$/i, '');
    return BOT_SLUG_RE.test(slug) ? `${slug}[bot]` : null;
}

/** Bot の数値の id を正の整数にそろえる。違えば null */
function normalizeBotId(id) {
    if (id == null || id === '') return null;
    const s = String(id).trim();
    if (!/^[1-9][0-9]{0,15}$/.test(s)) return null;
    return Number(s);
}

/**
 * env から目印を信じる Bot を決める（純粋関数・#2911）。`AUTOPILOT_BOT_LOGIN`（slug か `<slug>[bot]`）と
 * `AUTOPILOT_BOT_ID`（数値）を読む。login が無い・おかしければ既定の Bot。既定と違う Bot で id が無ければ、
 * 既定の id を使わず null（id では比べない）。daemon は worker の env にこの 2 つを入れて渡す（{@link autopilotBotEnv}）。
 * @param {object} [env]
 * @returns {{login:string, id:(number|null)}}
 */
function botIdentityFromEnv(env) {
    const e = env || {};
    const login = normalizeBotLogin(e.AUTOPILOT_BOT_LOGIN);
    if (!login) return { login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID };
    const id = normalizeBotId(e.AUTOPILOT_BOT_ID);
    if (id != null) return { login, id };
    return { login, id: loginKey(login) === loginKey(AUTOPILOT_BOT_LOGIN) ? AUTOPILOT_BOT_ID : null };
}

/**
 * `bin/bot-token --bot-email` の出力（`<slug>[bot]\t<id>+<slug>[bot]@users.noreply.github.com`）から
 * Bot の login と id を取る（純粋関数・#2911）。email の slug が名前と違うときは id を信じない。読めなければ null。
 * @param {*} stdout
 * @returns {{login:string, id:(number|null)}|null}
 */
function parseBotEmailOutput(stdout) {
    if (typeof stdout !== 'string') return null;
    const parts = stdout.trim().split(/\s+/);
    const login = normalizeBotLogin(parts[0] || '');
    if (!login || parts.length > 2) return null;
    const m = /^([0-9]+)\+([^@]+)@/.exec(parts[1] || '');
    const id = m && loginKey(m[2]) === loginKey(login) ? normalizeBotId(m[1]) : null;
    return { login, id };
}

/**
 * いま信じている Bot と、Bot の設定（`bin/bot-token --bot-email`）の Bot が食い違うときの daemon のログの 1 行
 * （純粋関数・#2911）。食い違いが無ければ null。設定側に id が無いだけなら食い違いとしない。
 * @param {{login:string, id:(number|null)}} configured
 * @param {{login:string, id:(number|null)}} actual
 * @returns {string|null}
 */
function botIdentityMismatchLine(configured, actual) {
    if (!configured || !actual) return null;
    const sameLogin = loginKey(configured.login) === loginKey(actual.login);
    const sameId = configured.id == null || actual.id == null || configured.id === actual.id;
    if (sameLogin && sameId) return null;
    const show = (b) => `${b.login}${b.id != null ? ` (id ${b.id})` : ''}`;
    return `bot: 目印を信じる Bot の設定 ${show(configured)} が Bot の設定（bin/bot-token --bot-email）の ` +
        `${show(actual)} と違う — Bot の設定のほうを使う`;
}

/**
 * daemon が起動のときに決め直す Bot（純粋関数・#2911）。Bot の設定（`bin/bot-token --bot-email`）の値を使うが、
 * login が同じで設定側に id が無いときは、いまの id を残す（id での比べを黙って外さない）。
 * @param {{login:string, id:(number|null)}} current
 * @param {{login:string, id:(number|null)}} actual
 * @returns {{login:string, id:(number|null)}}
 */
function chooseAutopilotBot(current, actual) {
    if (actual.id == null && current && loginKey(current.login) === loginKey(actual.login)) {
        return { login: actual.login, id: current.id };
    }
    return actual;
}

/**
 * 目印を信じる Bot（#2911）。読み込んだときに env（`AUTOPILOT_BOT_LOGIN` / `AUTOPILOT_BOT_ID`）から決め、
 * daemon は起動のときに Bot の設定から決め直す（{@link setAutopilotBot}）。worker の道具
 * （`bin/author-permissions`・プロンプトの `node -e`）は、daemon が渡した env で同じ値になる。
 * 判定の関数（{@link isAutopilotBot}）がここを読む 1 か所だけの設定。
 */
let autopilotBot = botIdentityFromEnv(process.env);

/**
 * 目印を信じる Bot を決める（#2911）。daemon の起動時に 1 回だけ呼ぶ。おかしな login は受けない（投げる）。
 * @param {{login:string, id?:(number|null)}} identity
 */
function setAutopilotBot(identity) {
    const login = normalizeBotLogin(identity && identity.login);
    if (!login) throw new Error('setAutopilotBot: Bot の login の形が違う');
    autopilotBot = { login, id: normalizeBotId(identity.id) };
}

/** いま目印を信じる Bot（#2911） */
function getAutopilotBot() {
    return { ...autopilotBot };
}

/**
 * worker に渡す env（#2911）。`bin/author-permissions` とプロンプトの `node -e` が、daemon と同じ Bot を信じるように。
 * @param {{login:string, id:(number|null)}} [identity] 既定はいまの Bot
 * @returns {{AUTOPILOT_BOT_LOGIN:string, AUTOPILOT_BOT_ID:string}}
 */
function autopilotBotEnv(identity = autopilotBot) {
    return { AUTOPILOT_BOT_LOGIN: identity.login, AUTOPILOT_BOT_ID: identity.id != null ? String(identity.id) : '' };
}

/**
 * このリポジトリの CI（GitHub Actions）の login（#2900）。ブランチのプレビューの URL のコメントを書く。
 * 目印は信じないが、ふつうのコメントは読む（DoD の引き継ぎがプレビューの URL を拾う・`extractPreviewUrl`）。
 */
const CI_BOT_LOGIN = 'github-actions[bot]';

/** 信用するリポジトリの権限（#2900）。書きこみの権限がある人だけ。`read`・`triage`・`none` は信用しない */
const TRUSTED_PERMISSIONS = new Set(['admin', 'maintain', 'write']);

/** コメントの目印（autopilot の機械が読む HTML コメント）の頭（#2900） */
const AUTOPILOT_MARKER_PREFIX = '<!-- autopilot';

/** login を比べる形にする（`[bot]` を外して小文字に・#2900） */
function loginKey(login) {
    return String(login || '').replace(/\[bot\]$/i, '').toLowerCase();
}

/**
 * 書いた人の種類が GitHub App の bot か（純粋関数・#2900）。REST の `type` か GraphQL の `__typename` が `Bot` であること。
 * login の `[bot]` は見ない（なりすましの判定には使えない）。種類が書かれていない形も bot とみなさない（信用しない側）。
 * @param {{type?:string, __typename?:string}|null|undefined} user
 * @returns {boolean}
 */
function isBotKind(user) {
    if (!user) return false;
    // REST と GraphQL の両方の欄があって食い違う形は信じない
    if ((user.type != null && user.type !== 'Bot') || (user.__typename != null && user.__typename !== 'Bot')) return false;
    return user.type === 'Bot' || user.__typename === 'Bot';
}

/**
 * 書いた人の login と種類が、指定の bot のものか（純粋関数・#2900）。login だけで比べると、同じ名前の
 * User（`smalruby3-editor-bot` など。User の login に `[bot]` は付けられないが、比べる形では `[bot]` を外す）が通るので、
 * 種類（{@link isBotKind}）が Bot であることを必須にし、`id` が分かるときは数値の id でも比べる。
 * @param {{login?:string, type?:string, __typename?:string, id?:*, databaseId?:*}|null|undefined} user
 * @param {string} login 比べる bot の login
 * @param {number|null} [id] 比べる bot の数値の id（分からなければ null）
 * @returns {boolean}
 */
function isBotAccount(user, login, id = null) {
    if (!user || !user.login || !isBotKind(user)) return false;
    if (loginKey(user.login) !== loginKey(login)) return false;
    if (id != null) {
        // REST は user.id が数値。GraphQL の id は node id（文字列）なので databaseId を見る
        const n = typeof user.id === 'number' ? user.id : (user.databaseId != null ? Number(user.databaseId) : null);
        if (n != null && n !== id) return false;
    }
    return true;
}

/**
 * 書いた人が autopilot の Bot か（純粋関数・#2900）。REST の `{login, type, id}` と GraphQL の
 * `{login, __typename, databaseId}` のどちらも受ける。種類が Bot であることが必須（同じ名前の User は Bot ではない）。
 * 書いた人が無いときは Bot とみなさない（信用しない側）。比べる Bot は {@link getAutopilotBot}（#2911）。
 * @param {{login?:string, type?:string, __typename?:string, id?:*, databaseId?:*}|null|undefined} user
 * @returns {boolean}
 */
function isAutopilotBot(user) {
    return isBotAccount(user, autopilotBot.login, autopilotBot.id);
}

/**
 * 書いた人がこのリポジトリの CI（GitHub Actions）か（純粋関数・#2900）。{@link isAutopilotBot} と同じく種類が Bot であることが必須。
 * @param {object|null|undefined} user
 * @returns {boolean}
 */
function isCiBot(user) {
    return isBotAccount(user, CI_BOT_LOGIN);
}

/**
 * 書いた人が bot（GitHub App）か（純粋関数・#2900）。REST の `type`・GraphQL の `__typename`・login の `[bot]` のどれかで見る。
 * bot はリポジトリの権限を問い合わせても分からないので、権限では判定しない。
 * @param {{login?:string, type?:string, __typename?:string}} user
 * @returns {boolean}
 */
function isAppUser(user) {
    return Boolean(user) && (user.type === 'Bot' || user.__typename === 'Bot' || /\[bot\]$/i.test(String(user.login || '')));
}

/**
 * login の権限を引く（純粋関数・#2900）。`permissions` は `{login: permission}` か Map。
 * 大文字と小文字は区別しない（GitHub の login は区別しない）。無ければ null。
 */
function permissionOf(permissions, login) {
    if (!permissions || !login) return null;
    const key = loginKey(login);
    if (permissions instanceof Map) {
        for (const [k, v] of permissions) if (loginKey(k) === key) return v || null;
        return null;
    }
    for (const k of Object.keys(permissions)) if (loginKey(k) === key) return permissions[k] || null;
    return null;
}

/**
 * 信用する書き手か（純粋関数・#2900）。公開リポジトリでは誰でもコメント・レビューを書けるので、
 * 「Bot でない = 人間」とみなさず、**このリポジトリへの書きこみの権限（admin・maintain・write）がある人**と
 * **autopilot の Bot** だけを信用する。権限が分からない（問い合わせに失敗した・渡されていない）人は信用しない。
 * `author_association` は使わない（人間も org の公開のメンバーでないと `NONE` になる）。
 * @param {{login?:string, type?:string, __typename?:string}|null|undefined} user
 * @param {Object<string,string>|Map<string,string>} [permissions] login → 権限（`GET .../collaborators/{login}/permission`）
 * @returns {boolean}
 */
function isTrustedAuthor(user, permissions) {
    if (!user || !user.login) return false;
    if (isAutopilotBot(user)) return true;
    // ほかの bot（App）はリポジトリの権限を持たない（問い合わせても分からない）ので信用しない
    if (isAppUser(user)) return false;
    return TRUSTED_PERMISSIONS.has(String(permissionOf(permissions, user.login) || '').toLowerCase());
}

/**
 * 書きこみの権限がある**人間**か（純粋関数・#5042）。autopilot の Bot も入れない。
 * タスク（Kind=Task）は予定どおりに勝手に動くので、コンテナが乗っ取られて Bot の名義で Issue を書かれても
 * 動かないように、人間の名義だけを信じる。
 * @param {object|null} user { login, type | __typename }
 * @param {object|Map} permissions login → 権限
 * @returns {boolean}
 */
function isTrustedHuman(user, permissions) {
    return !isAppUser(user) && isTrustedAuthor(user, permissions);
}

/**
 * 目印を信じてよいコメントか（純粋関数・#2900）。autopilot の Bot が書いたものだけ（ほかの bot・外部の人が目印を写しても
 * 信じない）。書いた人の欄が無い形（`user` が undefined・null）も信じない（信用しない側に倒す）。daemon の
 * listIssueComments も worker が REST で読んだコメントも `user` を持つ。目印を読む関数（対応済みの印・review のまとめ・
 * リリース確認の round）はみなこれを通す。
 * @param {{user?:(object|null)}|null|undefined} comment
 * @returns {boolean}
 */
function isAutopilotMarkerComment(comment) {
    return Boolean(comment) && isAutopilotBot(comment.user);
}

/**
 * 権限を問い合わせる login を選ぶ（純粋関数・#2900）。bot と書いた人の無いものは問わない（Bot は信用、
 * ほかの bot は信用しないと決まっている）。重複は 1 つにする。
 * @param {Array<{login?:string, type?:string, __typename?:string}|null>} users
 * @returns {string[]}
 */
function permissionLoginsFor(users) {
    const out = new Map();
    for (const u of users || []) {
        if (!u || !u.login) continue;
        if (isAppUser(u)) continue;
        const key = loginKey(u.login);
        if (!out.has(key)) out.set(key, u.login);
    }
    return [...out.values()];
}

/** 権限の覚えを使う時間（#2900）。権限はめったに変わらないので 1 時間。権限が無いと分かった失敗（404）は 5 分で取り直す（403・5xx などの一時の失敗は覚えない・#4624） */
const PERMISSION_CACHE_TTL_MS = 60 * 60 * 1000;
const PERMISSION_FAILURE_TTL_MS = 5 * 60 * 1000;

/**
 * 権限の覚え（daemon のメモリ）から、使えるものと問い合わせるものを分ける（純粋関数・#2900）。
 * 同じ人に何度も問わない（`.claude/rules/autopilot/github-api.md`）。失敗（permission が null）は
 * 短い時間だけ覚え、そのあいだは信用しない（失敗した人に毎 tick 問い直さない）。
 * @param {string[]} logins
 * @param {Map<string,{permission:(string|null), at:number}>} cache loginKey → 覚え
 * @param {number} nowMs
 * @param {{ttlMs?:number, failureTtlMs?:number}} [opts]
 * @returns {{known:Object<string,(string|null)>, fetch:string[]}}
 */
function permissionCachePlan(logins, cache, nowMs, opts = {}) {
    const ttl = opts.ttlMs || PERMISSION_CACHE_TTL_MS;
    const failTtl = opts.failureTtlMs || PERMISSION_FAILURE_TTL_MS;
    const known = {};
    const fetch = [];
    for (const login of logins || []) {
        const hit = cache && cache.get(loginKey(login));
        const age = hit ? nowMs - toMs(hit.at) : Infinity;
        if (hit && age >= 0 && age < (hit.permission ? ttl : failTtl)) known[login] = hit.permission || null;
        else fetch.push(login);
    }
    return { known, fetch };
}

/**
 * Issue / PR のコメントのうち、daemon が読んでよいものを選ぶ（純粋関数・#2900）。
 * - autopilot の Bot のもの: 読む（目印もここだけを信じる）
 * - 書きこみの権限がある人・このリポジトリの CI のもの: 目印の無いものだけ読む（目印を写しても目印として扱わない）
 * - それ以外（外部の人・ほかの bot・書いた人の無いもの）: 読まない
 * 捨てたものは理由だけを返す（中身はログに出さない）。`upsertMarkedComment` も読んだものしか書きかえないので、
 * 外部の人の偽の目印のコメントを書きかえ・消そうとして失敗することも無くなる。
 * @param {Array<{id:*, body?:string, user?:object}>} comments
 * @param {Object<string,string>|Map<string,string>} permissions
 * @returns {{kept:object[], dropped:Array<{id:*, login:(string|null), reason:('untrusted'|'marker')}>}}
 */
function screenComments(comments, permissions) {
    const kept = [];
    const dropped = [];
    for (const c of comments || []) {
        if (!c) continue;
        const user = c.user || null;
        if (isAutopilotBot(user)) { kept.push(c); continue; }
        const trusted = isTrustedAuthor(user, permissions) || isCiBot(user);
        const login = (user && user.login) || null;
        if (!trusted) { dropped.push({ id: c.id, login, reason: 'untrusted' }); continue; }
        if (String(c.body || '').includes(AUTOPILOT_MARKER_PREFIX)) { dropped.push({ id: c.id, login, reason: 'marker' }); continue; }
        kept.push(c);
    }
    return { kept, dropped };
}

/**
 * 捨てた書きこみのログの 1 行（純粋関数・#2900）。中身は出さない（誰の・何番の・なぜだけ）。
 * @param {string} where `#123 comments` のような場所
 * @param {Array<{id:*, login:(string|null), reason:string}>} dropped
 * @returns {string|null} 捨てたものが無ければ null
 */
function untrustedLogLine(where, dropped) {
    if (!dropped || !dropped.length) return null;
    const parts = dropped.map((d) => `${d.login || '(unknown)'}:${d.id}${d.reason === 'marker' ? '(目印)' : ''}`);
    return `${where}: 信用しない書き手のため読まなかった ${dropped.length} 件 [${parts.join(', ')}]`;
}

/**
 * 外部の人の Issue を止めたときの説明コメントの目印（#2901）。autopilot の Bot のものだけを信じ、同じ説明を何度も書かない。
 */
const UNTRUSTED_ISSUE_MARKER = '<!-- autopilot-untrusted-issue -->';

/**
 * GraphQL の issue（`author` と `userContentEdits`）を、判定に使う形にする（純粋関数・#2901）。
 * 書き手の欄が消えた（ghost）ものは null のまま残す（信用しない側に倒す）。
 * @param {{author?:object|null, userContentEdits?:{nodes?:Array}}|null} node
 * @returns {{author:(object|null), edits:Array<{at:number, editor:(object|null)}>}|null}
 */
function normalizeIssueAuthorship(node) {
    if (!node) return null;
    const edits = [];
    for (const e of (node.userContentEdits && node.userContentEdits.nodes) || []) {
        if (!e) continue;
        edits.push({ at: toMs(e.editedAt), editor: e.editor || null });
    }
    return { author: node.author || null, edits };
}

/**
 * いまの本文を最後に書いた人（純粋関数・#2901）。編集が無ければ undefined（書き手そのもの）。
 * 並びの順に頼らず、時刻で最後のものを選ぶ。
 */
function latestBodyEdit(authorship) {
    let last;
    for (const e of (authorship && authorship.edits) || []) {
        if (!last || e.at >= last.at) last = e;
    }
    return last;
}

/**
 * Issue の書き手と、いまの本文を最後に書いた人のうち、権限を問う login（純粋関数・#2901）。
 * @param {{author:(object|null), edits:Array}|null} authorship
 * @returns {string[]}
 */
function issueTrustLogins(authorship) {
    if (!authorship) return [];
    const last = latestBodyEdit(authorship);
    return permissionLoginsFor([authorship.author, last ? last.editor : null]);
}

/**
 * Issue で作業してよいか（純粋関数・#2901）。公開リポジトリでは誰でも Issue を立てられるので、
 * **Issue を書いた人**と**いまの本文を最後に書いた人**が、どちらも信用する書き手（{@link isTrustedAuthor}）
 * でなければ作業しない。外部の人の Issue は、人間か AI が自分の Issue（sub-issue）に書き直してから任せる。
 * 信用しない人の編集のあとで信用する人が本文を書き直したら、中身を確かめたとみなして作業してよい。
 * @param {{author:(object|null), edits:Array<{at:number, editor:(object|null)}>}|null} authorship
 *   {@link normalizeIssueAuthorship} の戻り。読めなかったときは null
 * @param {Object<string,(string|null)>|Map<string,(string|null)>} permissions login → リポジトリの権限
 * @param {{humanOnly?: boolean}} [opts] humanOnly は、autopilot の Bot も信用しない（タスクの Issue・#5042）。止める理由に author・editor も返す
 * @returns {{action:'ok'}|{action:'unavailable'}|{action:'block', reason:('author'|'edit'), login:(string|null), known:boolean}}
 *   `known` は権限が分かった（問い合わせに成功した）か。分からないときも信用しない
 */
function issueTrustPlan(authorship, permissions, opts = {}) {
    if (!authorship) return { action: 'unavailable' };
    const trusted = opts.humanOnly ? isTrustedHuman : isTrustedAuthor;
    const verdict = (user, reason) => {
        if (trusted(user, permissions)) return null;
        const login = (user && user.login) || null;
        const plan = { action: 'block', reason, login, known: login ? permissionOf(permissions, login) !== null : false };
        if (!opts.humanOnly) return plan;
        const edit = latestBodyEdit(authorship);
        const editor = edit ? edit.editor : authorship.author;
        return { ...plan, humanOnly: true, app: isAppUser(user), author: (authorship.author && authorship.author.login) || null, editor: (editor && editor.login) || null };
    };
    const byAuthor = verdict(authorship.author, 'author');
    if (byAuthor) return byAuthor;
    const last = latestBodyEdit(authorship);
    const byEdit = last ? verdict(last.editor, 'edit') : null;
    return byEdit || { action: 'ok' };
}

/** login を Issue の文に入れる形にする。Markdown・メンションを混ぜさせない */
function loginLabel(login) {
    const raw = String(login || '');
    return /^[A-Za-z0-9-]+(\[bot\])?$/.test(raw) ? `\`${raw}\`` : '（分からない）';
}

/** タスクの Issue を止めた説明（{@link untrustedIssueBody} の `humanOnly` の分・#5042） */
function untrustedTaskBody(plan) {
    const unknown = !plan.app && !plan.known
        ? ['', '（権限を確かめられなかった場合も、安全のため同じ扱いにしています。一時的な失敗なら、🙋 を外すと確かめ直します。）'] : [];
    return [
        UNTRUSTED_ISSUE_MARKER,
        '🗓 autopilot: このタスクは動かさず **Blocked** にしました。タスク（Kind=Task）は、書きこみの権限がある**人間**が Issue を作り、'
            + 'いまの本文も人間が書いたときだけ動かします。autopilot の Bot のものも動かしません（乗っ取られたときに、勝手にタスクを増やされないため）。',
        '',
        `- 作った人: ${loginLabel(plan.author)}${plan.reason === 'author' ? ' ← 足りない' : ''}`,
        `- 本文を最後に書いた人: ${loginLabel(plan.editor)}${plan.reason === 'edit' ? ' ← 足りない' : ''}`,
        ...unknown,
        '',
        plan.reason === 'author'
            ? '**人間の対応**: 中身を確かめ、要るタスクなら、人間の名義で新しい Issue に作り直してください。この Issue は閉じてください。'
            : '**人間の対応**: 本文を読み、このままでよければ、人間が本文を少しでも編集して保存してから 🙋 を外してください（最後に書いた人が人間になります）。',
    ].join('\n');
}

/**
 * 外部の人の Issue を止めたときの説明コメント（純粋関数・#2901）。login は英数字とハイフンだけを出す
 * （外部の人の名前で Markdown を崩させない・メンションで通知しない）。
 * @param {{reason:('author'|'edit'), login:(string|null), known:boolean}} plan
 * @param {string|null} [steps] {@link humanStepsText}
 * @returns {string}
 */
function untrustedIssueBody(plan, steps = null) {
    if (plan && plan.humanOnly) return untrustedTaskBody(plan);
    const raw = String((plan && plan.login) || '');
    const who = /^[A-Za-z0-9-]+(\[bot\])?$/.test(raw) ? `\`${raw}\`` : '（分からない書き手）';
    // 権限を確かめられなかった（問い合わせの失敗）ときは「権限が無い」と言い切らない
    const whom = plan && plan.known
        ? `このリポジトリへの書きこみの権限が無い人（${who}）`
        : `このリポジトリへの書きこみの権限を確かめられなかった人（${who}）`;
    const what = plan && plan.reason === 'edit'
        ? `この Issue の本文を、${whom}が最後に書きかえました。`
        : `この Issue は、${whom}が書きました。`;
    // 外部の人が書いた Issue は、本文を直して手順どおりに動かしても、書き手の確かめでまた止まる。手順は、本文の書き直しで済むときだけ書く
    const fixable = steps && plan && plan.reason === 'edit';
    const retry = fixable ? '下の手順で動かすと' : steps ? `次の手順で動かすと${stepsMoveStatus(steps) ? '（🙋 を取るだけでは動きません）' : ''}、` : '🙋 を外すと';
    const unknown = plan && !plan.known
        ? `\n\n（権限を確かめられなかった場合も、安全のため同じ扱いにしています。一時的な失敗なら、${retry}確かめ直します。${steps && !fixable ? `手順: ${steps}。` : ''}）`
        : '';
    return [
        UNTRUSTED_ISSUE_MARKER,
        `🤖 autopilot: ${what}外部の人の文を指示として読まないため、autopilot はこの Issue では作業せず **Blocked** にしました。${unknown}`,
        '',
        fixable ? humanStepsText(steps, '', '中身を確かめ、信用する人が本文を書き直してください。') : '**人間の対応**: 中身を確かめ、任せたいことを **自分の Issue（この Issue の sub-issue）に書き直して** から enroll してください。'
            + 'この Issue は参照だけにします（Icebox / Close にしても構いません）。'
            + (plan && plan.reason === 'edit' ? '本文を確かめて信用する人が書き直したときは、🙋 を外すと再開します。' : ''),
    ].join('\n');
}

/**
 * 外部の人の Issue の説明を、autopilot の Bot がもう書いたか（純粋関数・#2901）。
 * @param {Array<{body?:string, user?:object}>} comments
 * @returns {boolean}
 */
function hasUntrustedIssueComment(comments) {
    return (comments || []).some((c) => isAutopilotMarkerComment(c) && String(c.body || '').includes(UNTRUSTED_ISSUE_MARKER));
}

/**
 * address-review が対応する Request changes レビューを選ぶ（純粋関数）。
 *
 * 人間ゲート（Review / DoD）を開いたときに address-review が扱うのは、**人間が Request changes で
 * 出したレビューのうち、まだ対応していないものだけ**。コメントや approve、Comment だけの
 * レビューは対応の依頼とみなさない（人間が気軽にコメントできるように）。
 * @param {Array<{id:number, state:string, user?:{login?:string,type?:string}, submitted_at?:string}>} reviews
 *   PR のレビュー（REST `pulls/<n>/reviews`）
 * @param {Array<{body?: string}>} comments PR の会話コメント（対応済みマーカーを探す）
 * @param {Object<string,string>|Map<string,string>} [permissions] login → リポジトリの権限（#2900）。
 *   書きこみの権限がある人のレビューだけを選ぶ（外部の人の Request changes は読まない）。渡さなければ誰も信用しない
 * @returns {Array<object>} submitted_at の古い順
 */
function selectRequestedReviews(reviews, comments, permissions) {
    const handled = handledReviewIds(comments);
    return (reviews || [])
        .filter((r) => r && r.state === 'CHANGES_REQUESTED' && !isBotUser(r.user) && isTrustedAuthor(r.user, permissions)
            && !handled.has(Number(r.id)))
        .sort((a, b) => toMs(a.submitted_at) - toMs(b.submitted_at));
}

/**
 * レビュー本文から、指定された GitHub コメントの URL を拾う（純粋関数）。
 * 人間は「このコメントの FYI1 を直して」のように、対応してほしいコメントの URL を
 * Request changes の本文に貼る。
 * - `#issuecomment-<id>` → 会話コメント（`issues/comments/<id>`）
 * - `#discussion_r<id>` / `/files#r<id>` → 行コメント（`pulls/comments/<id>`）
 * - `#pullrequestreview-<id>` → レビュー（`pulls/<n>/reviews/<id>`）
 * @param {string} text
 * @returns {Array<{kind:'issue-comment'|'review-comment'|'review', id:number}>} 出現順・重複なし
 */
function extractCommentRefs(text) {
    const re = /#(issuecomment-|discussion_r|r|pullrequestreview-)(\d+)\b/g;
    const kinds = {
        'issuecomment-': 'issue-comment',
        discussion_r: 'review-comment',
        r: 'review-comment',
        'pullrequestreview-': 'review',
    };
    const out = [];
    const seen = new Set();
    for (const m of String(text || '').matchAll(re)) {
        // `#r<id>` は PR の files ビューの行コメントだけ（Issue 番号の `#123` と混同しない）
        if (m[1] === 'r' && !/\/files#r\d+$/.test(text.slice(0, m.index + m[0].length))) continue;
        const ref = { kind: kinds[m[1]], id: Number(m[2]) };
        const key = `${ref.kind}:${ref.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(ref);
    }
    return out;
}

/**
 * 人間ゲートの解除判定（純粋関数）。Issue / PR の 🙋 ラベルのどちらかが外れたら解除
 * （{@link isHitlReleased}）。**ラベルだけ**で開く: 人間のコメントや Request changes では開かない。
 * コメントで worker が動き出すと、人間が気軽にコメントできないため。対応してほしいことは
 * Request changes にまとめ、🙋 を外して渡す（address-review が対応するのはその Request changes
 * だけ・{@link selectRequestedReviews}）。
 * もう 1 つの合図は、モニターの「答えて先へ進める」（人間の明示操作）を受けて daemon が 🙋 を外したこと
 * （`ctx.monitorReleased`・{@link withMonitorReleases}）。daemon はラベルを外してから立てるので
 * 「🙋 を外したら開く」と同じ意味で、ラベルの読み直しが遅れても開くようにするためのもの。
 * 「メモだけ保存」やコメントでは立たない。
 * @param {object} item { hitlLabel }
 * @param {object} ctx { hitlSignals, monitorReleased }
 * @returns {boolean}
 */
function isGateReleased(item, ctx = {}) {
    if (ctx.monitorReleased) return true;
    return ctx.hitlSignals ? isHitlReleased(ctx.hitlSignals) : !(item && item.hitlLabel);
}

/** タスク（一度きり・定期の仕事）の Issue の Kind（#4430）。PR を作らないので、Issue のフェーズには回さない */
const TASK_KIND = 'Task';

/**
 * Kind=Task の Issue か（純粋関数・#4642）。{@link phaseForItem} と、フェーズを通らずに worker を起こす・
 * Project のフィールドを書く選別（stalled 復帰・stuck 検知・merge 検知・自動マージ・確かめ直しなど）が、
 * 「EPIC でなければふつうの Issue」とみなさないために使う。動かすのは専用の道（{@link selectTaskIssueItems}）だけ。
 * @param {object|null} item { kind }
 * @returns {boolean}
 */
function isTaskItem(item) {
    return Boolean(item) && item.kind === TASK_KIND;
}

/**
 * タスクとして動かす Issue を選ぶ（純粋関数・#4644）。担当の Kind=Task で、終端でないもの。
 * Icebox は人間が止めたものなので選ばない。ほかの Status の違いは見ない（予定とゴーサインは本文・目印・🙋 が正）。
 * @param {object[]} items Project items
 * @param {{assignee?: string}} [opts]
 * @returns {object[]}
 */
function selectTaskIssueItems(items, opts = {}) {
    return (items || []).filter((it) => isTaskItem(it) && !TERMINAL_STATUSES.has(it.status) && it.status !== 'Icebox'
        && ownsItem(it, opts.assignee));
}

/**
 * merge は HITL と独立した「前進シグナル」。PR が merge されたとき、ひも付く Issue を
 * どの Status へ進めるかを返す（純粋関数）。
 * - leaf（Kind=Issue）: `Close`（HITL ラベル/フィールドが残っていても進める）
 * - EPIC: `null`（子 PR の merge では完了しない。EPIC 運用 原則3/4）
 * - Task: `null`（PR を作らない。閉じるのは人間・#4642）
 * @param {string} kind `EPIC` | `Issue` | `Task`（未指定は leaf 扱い）
 * @returns {string|null} 進める先の Status、または進めない場合 null
 */
function progressOnMerge(kind) {
    return kind === 'EPIC' || kind === TASK_KIND ? null : 'Close';
}

/**
 * merge 後の前進をチェックすべき Status の集合。
 * PR が出た後〜Close 前の leaf だけを対象にする（New Item/Backlog/Sprint Backlog はまだ PR が
 * 無いので除外、Close/Done は終端・Icebox は保留なので除外）。人間は Review でも DoD でも手動
 * merge しうるため In Progress / Review / DoD を見る。Blocked も人間ゲートで、人間の判断で PR が
 * merge されうる（merge は HITL と独立した前進シグナル）。PR 本文に `Closes` が無いと GitHub が
 * Issue を閉じず closed-reconcile も効かないので、ここで拾わないと Blocked のまま残る（#1351）。
 * Discussing / Awaiting Continuation は AI Status で、Status は New Item・Backlog（PR 前）/
 * In Progress なので Status の集合として別に足すものは無い。
 */
const MERGE_CHECK_STATUSES = new Set(['In Progress', 'Review', 'DoD', 'Blocked']);

/**
 * Project item から「merge 検知の対象（連携 PR が merge 済みか問い合わせる価値がある）」を選ぶ。
 * 純粋関数。GitHub への問い合わせは I/O 側（daemon）が行うので、ここでは候補の絞り込みだけ。
 * @param {object[]} items 各 { issue, status, kind, ... }
 * @returns {object[]} merge チェック対象
 */
function selectMergeCandidates(items) {
    return (items || []).filter(
        (it) => it && !isTrackerItem(it) && !isTaskItem(it) && MERGE_CHECK_STATUSES.has(it.status),
    );
}

/**
 * 連携 PR の merge を検知したときに Project へ書く意図を返す（純粋関数）。
 * leaf（Kind=Issue）で PR が merge 済みなら Close へ前進し、AI Status をクリアする
 * （merge は HITL と独立した前進シグナル）。HITL の解除（🙋 ラベル除去）は Project フィールド
 * ではなく face sync が行う（#813）ので、ここでは Project 意図に HITL を含めない。
 * EPIC・未 merge・既に target の場合は空配列（冪等）。
 * @param {object} item { status, kind }
 * @param {boolean} prMerged 連携 PR が merge 済みか
 * @returns {Array<{field: string, value: string|null}>}
 */
function mergeProgressionIntents(item, prMerged) {
    if (!prMerged) return [];
    const target = progressOnMerge(item && item.kind);
    if (target == null) return []; // EPIC は子 PR の merge で閉じない・Task は PR を持たない
    if (item && item.status === target) return []; // 冪等: 既に Close なら何もしない
    return [
        { field: 'Status', value: target },
        { field: 'AI Status', value: null },
    ];
}

/**
 * 終端 Status の集合。GitHub issue が close 済みでも、Project がこれらなら整合済みとみなす
 * （Close は完了、Done は upstream 由来の完了。これ以外は GitHub と乖離なので reconcile 対象）。
 */
const TERMINAL_STATUSES = new Set(['Close', 'Done']);

/**
 * GitHub で closed な issue のうち、Project Status がまだ終端（Close/Done）でない item を選ぶ
 * （純粋関数・#843）。「GitHub issue 状態 → Project Close」の整合パス用。
 *
 * merge-progression（{@link selectMergeCandidates}）は **leaf の連携 PR merge** だけを見るため、
 * (A) 非デフォルト base 宛て PR で GitHub の `Closes #N` が効かず手動 close した leaf、
 * (B) 統合 PR の `Closes #<epic>` で閉じた EPIC、(C) 人手で閉じた issue が Project に取り残される。
 * ここは **closed という事実だけ**を根拠に整合するので EPIC も対象に含める（子 PR merge とは別経路）。
 * 既に終端の item は除外（冪等）。実行中 item の除外は I/O 側（daemon）が行う。
 * @param {object[]} items 各 { issue, status, kind, ... }
 * @param {Set<number>|number[]} closedSet GitHub で closed な issue 番号の集合（配列も可）
 * @returns {object[]} reconcile 対象（closed かつ非終端）
 */
function selectClosedToReconcile(items, closedSet) {
    const closed = closedSet instanceof Set ? closedSet : new Set(closedSet || []);
    return (items || []).filter(
        (it) => it && closed.has(it.issue) && !TERMINAL_STATUSES.has(it.status),
    );
}

/**
 * dispatch の判断に使う item から、GitHub で閉じている Issue を除く（純粋関数・#2540）。
 *
 * 閉じた Issue の Status が空（New Item）や In Progress のままだと、拾う判定（triage・stalled 復帰）が
 * reconcile より先に worker を起こし、running に入った item を reconcile が飛ばす。その結果
 * 「triage が閉じる → Status が空に戻る → また triage」が続いた（#1916 で 4 回）。閉じた Issue は
 * 作業の対象ではないので、拾う前に外し、Close へそろえるのは {@link selectClosedToReconcile} に任せる。
 * @param {object[]} items Project items
 * @param {Set<number>|number[]} closedSet GitHub で閉じている Issue 番号
 * @returns {object[]} 閉じていない item（新しい配列）
 */
function excludeClosedItems(items, closedSet) {
    const closed = closedSet instanceof Set ? closedSet : new Set(closedSet || []);
    return (items || []).filter((it) => it && !closed.has(it.issue));
}

/**
 * フェーズの run が終わった時点で Issue が GitHub で閉じていたら、反映する意図を Close にそろえる
 * （純粋関数・#2540）。triage などが Issue を閉じて `nextStatus: null` を返すと、{@link applyResult} は
 * Status を消す（= New Item に戻り、また triage が走る）。閉じたという事実を見て Status=Close・
 * AI Status=空にする。Size / Kind などほかの意図はそのまま残す。
 *
 * done のときだけ書きかえる。hitl / error の結果は人間に渡す意図なので触らず、閉じた Issue は
 * 次の tick の reconcile（{@link selectClosedToReconcile}）が Close にする。
 * @param {Array<{field: string, value: string|null}>} intents applyResult などが返した意図
 * @param {{signal?: string, closed?: boolean}} opts run の signal と、Issue が閉じているか
 * @returns {Array<{field: string, value: string|null}>} 新しい配列
 */
function closedRunIntents(intents, opts = {}) {
    const list = intents || [];
    if (!opts.closed || opts.signal !== 'done') return [...list];
    const rest = list.filter((i) => i.field !== 'Status' && i.field !== 'AI Status');
    return [{ field: 'Status', value: 'Close' }, { field: 'AI Status', value: null }, ...rest];
}

/**
 * 人間がレビュー/検証して 🙋 を外すと autopilot が再開する「人間ゲート」状態。
 * Review（コードレビュー）と DoD（headful 検証）が該当し、いずれも 🙋 解除 = NG 差し戻しで
 * address-review へ渡す（OR セマンティクスも同じ・#821）。OK のときは人間が merge して
 * merge-progression が Close する（解除ではなく前進シグナル）。
 */
const HUMAN_GATE_STATUSES = new Set(['Review', 'DoD']);

/**
 * 協調的チェックポイント（EPIC #906）で worker が長時間実装を安全に中断したときの AI Status。
 * Status は動かさず `In Progress` のまま、AI Status だけこの値にする（Blocked/Review/DoD と違い
 * 専用 Status を用意しない — checkpoint は「実行中だった元フェーズへ戻る」ための一時停止であり、
 * Status 遷移を伴う人間判断（triage/review 等）とは性質が異なるため）。**常に HITL**
 * （🙋 を外すと同フェーズへ再 dispatch。継続の承認は毎回人間が行う設計）。
 */
const AWAITING_CONTINUATION_STATUS = 'Awaiting Continuation';

/**
 * 分解済み EPIC（🧭 トラッカー）のリリース確認の AI Status（#2430）。Status は In Progress のまま。
 * 子が全部済んだ（または残りが 🚀 after-release だけ）とき daemon が EPIC Decomposed からこの値にする
 * （release-check.js の `releaseCheckEntryIntents`）。🙋 なしなら release-check フェーズが走り、
 * 🙋 ありは人間の番（プレビューで確かめ、モニターの「確認の結果を書く」で結果を送ると 🙋 が外れる）。
 */
const RELEASE_CHECK_AI_STATUS = 'Release Check';

/**
 * Project item から「次に autopilot が自律実行すべきフェーズ」を決める（純粋関数）。
 * 人間駆動の状態（Close/Backlog/Icebox/Paused）や 🙋 ラベルあり（人間の番）では null（何もしない）。
 *
 * Review / DoD は特別: 人間がレビュー/検証を終えて HITL を解除したとき、autopilot が再開して
 * 指摘対応（address-review）へ進める。解除判定は OR セマンティクス（Issue・PR の 🙋 ラベルの
 * いずれか1つでも除去なら解除・#813）で、解除シグナルと PR レビュー状態は ctx 経由で daemon が
 * 渡す（純粋性を保つため I/O は外）。DoD は headful 検証の NG 差し戻しで、Review と対称（#821）。
 * @param {object} item { status, aiStatus, hitlLabel, kind }
 * @param {object} [ctx] { review, hitlSignals } — Review/DoD item の付帯情報
 * @returns {string|null} フェーズ名（triage/decompose/implement/address-review ...）または null
 */
function phaseForItem(item, ctx = {}) {
    if (!item) return null;
    // Kind=Task（#4642）はどの状態でも何もしない。🧭 が付いていてもリリース確認に回さないよう、先に見る
    if (isTaskItem(item)) return null;
    // 外の人の文に当たって止めた Issue は、ホストで続ける。どの状態でも拾わない
    if (isHostOnlyItem(item)) return null;
    // リリース確認（#2430）: 分解済み EPIC で唯一の AI の段。🙋 を外したときだけ進む（I2〜I3）。
    // 観点をまとめるか、結果を受けるかは、プロンプトがトラッカーの目印付きコメントから決める
    // （release-check.js の releaseCheckMode）。
    if (hasTrackingLabel(item) && item.status === 'In Progress' && item.aiStatus === RELEASE_CHECK_AI_STATUS) {
        return isGateReleased(item, ctx) ? 'release-check' : null;
    }
    // リリース確認の区切り（#4353・#4446）: トラッカーで走る段は release-check だけなので、トラッカーの
    // Awaiting Continuation は、continuation ファイルの元のフェーズによらず release-check の続きにする。
    // 🙋 が外れたら続きから再開する。続きのファイルが読めないときも、分解の前の decompose などが残した
    // 古い continuation ファイルの phase のときも release-check（トラッカーで implement を起こさず、
    // null にして出口の無い状態にもしない）
    if (hasTrackingLabel(item) && item.status === 'In Progress' && item.aiStatus === AWAITING_CONTINUATION_STATUS) {
        return isGateReleased(item, ctx) ? 'release-check' : null;
    }
    // 🧭 tracking ラベル付き = 分解済みの親トラッカー。作業 item ではないので何もしない
    // （完了は closed-reconcile が拾う）。Kind=EPIC でも未分解なら decompose 対象なので
    // ここではラベルだけを見る。
    if (hasTrackingLabel(item)) return null;
    const status = item.status || 'New Item';
    if (HUMAN_GATE_STATUSES.has(status)) {
        // 解除は 🙋 ラベルだけ（isGateReleased）。コメントや Request changes では開かない。
        // 開いたら必ず address-review へ渡す（#815/#821）。address-review は、まだ対応していない
        // Request changes のレビュー（selectRequestedReviews）で指定されたことだけに対応する。
        // 無ければ何もせず人間の merge を待つ。指定の意図の解釈はスキル側に置く（daemon は dispatch のみ）。
        if (!isGateReleased(item, ctx)) return null;
        // EPIC の流れ（PR の base が topic・#2385）: Review + 🙋 なしは「Must 0 で自動マージ待ち」。
        // 出口は daemon の自動マージ（epic-merge.js の applyEpicAutoMerge）。ctx.autoMerge は
        // epic-flow.js の markAutoMergeContexts が gate ctx の prBase から立てる。
        if (status === 'Review' && ctx.autoMerge) return null;
        // 小さな PR の画面を撮る前の DoD（#6118）。印は AI Status で、撮り終えると消える（人間が 🙋 を外した DoD には付いていない）
        if (isShotWaiting(item)) return 'verify';
        return 'address-review';
    }
    // Blocked も人間ゲート: run 失敗・stall 時に autopilot が入れる状態で、Blocked コメントは
    // 「🙋 を外すと再開」と案内する。解除されたら PR があれば address-review（スレッドを読んで
    // 対応）、無ければ triage（再トリアージして Backlog/Sprint Backlog へ再ルート）で再開する。
    // 以前は Blocked に出口が無く、ラベルを外しても何も起きない固着状態だった。
    // ただし実作業系フェーズの判断待ち（hitl → Blocked・#1310。AI Status は実作業のまま残る）に
    // 人間がモニターで答えて開いたときは、元のフェーズへ戻す（#3596。triage に回すと Sprint Backlog
    // にあった Issue を Backlog へ下げて止めることがある）。
    if (status === 'Blocked') {
        if (!isGateReleased(item, ctx)) return null;
        // 分解の途中で止まった EPIC は、triage に回すと Backlog に下がって止まる。分解をやり直す（#6308）
        if (epicCut(item)) return 'decompose';
        const resume = blockedResumePhase(item, ctx);
        if (resume) return resume;
        return ctx.pr ? 'address-review' : 'triage';
    }
    // 協調的チェックポイント（EPIC #906）: soft-limit で worker が安全に中断し継続待ちになった
    // 状態。Status は In Progress のまま、AI Status だけこの値になる。常に HITL（🙋 を外すと
    // 同フェーズへ再 dispatch）。元フェーズ名は Project フィールドに残せないため、daemon が
    // continuation ファイル（{@link parseContinuationFile}）から読んで ctx.continuation.phase
    // として渡す。無ければ implement にフォールバック（checkpoint は主に実装フェーズで発生）。
    // EPIC は実装しないので decompose にする（ここに来る EPIC は 🧭 が無い = 分解の途中・#6308）。
    if (status === 'In Progress' && item.aiStatus === AWAITING_CONTINUATION_STATUS) {
        if (!isGateReleased(item, ctx)) return null;
        return (ctx.continuation && ctx.continuation.phase) || (item.kind === 'EPIC' ? 'decompose' : 'implement');
    }
    // 実装前ディスカッション（discuss）: triage が方針提案を出し AI Status=Discussing で
    // 人間に渡した item は、人間が返信して 🙋 を外すたびにここへ戻ってくる。
    // 議論の往復中も Status は動かさない（Backlog / New Item に固定）ので、triage との
    // 再提案ループでステータスが固着・振動しない。承認されたら discuss が
    // Sprint Backlog を返し、implement へ直接ハンドオフされる。
    if ((status === 'New Item' || status === 'Backlog') && item.aiStatus === 'Discussing') {
        return isGateReleased(item, ctx) ? 'discuss' : null;
    }
    // decompose の分解案 HITL（#915）: 分解案を提示した decompose は Status/AI Status を
    // 動かさず（In Progress/Decomposing のまま）人間の承認を待つ（autopilot-decompose.md）。
    // 解除されたら decompose を再ディスパッチする（分解案コメントの有無で phase A/B を
    // 冪等に判定するので、そのまま再実行して構わない）。
    if (status === 'In Progress' && item.aiStatus === 'Decomposing') {
        return isGateReleased(item, ctx) ? 'decompose' : null;
    }
    // triage の Icebox 提案・再検討待ち HITL（#915）: 提案段階では Status を動かさず
    // （In Progress/Triaging のまま）人間の判断を待つ（autopilot-triage.md）。解除されたら
    // 再トリアージする（人間のコメント指示を踏まえて判定し直す想定）。
    if (status === 'In Progress' && item.aiStatus === 'Triaging') {
        return isGateReleased(item, ctx) ? 'triage' : null;
    }
    // 人間の番（🙋 ラベルあり）。モニターの「答えて先へ進める」で daemon が外したものは外れた扱い
    if (item.hitlLabel && !ctx.monitorReleased) return null;
    if (status === 'New Item') return 'triage';
    if (status === 'Sprint Backlog') {
        return item.kind === 'EPIC' ? 'decompose' : 'implement';
    }
    // In Progress で AI Status=Self-Reviewing は implement 完了直後の状態（#805）。
    // daemon が autopilot-review（敵対的レビュー）を自動ディスパッチして人間レビュー待ちまで進める。
    // それ以外の In Progress は実行中の run が所有する。DoD/Close 等は人間駆動。
    if (status === 'In Progress' && item.aiStatus === 'Self-Reviewing') return 'review';
    // EPIC の流れの Must の直し（#2385）: review が Must を残したとき daemon は
    // In Progress + Addressing Comments（🙋 なし）にする。address-review が直して review へ戻す。
    if (status === 'In Progress' && item.aiStatus === 'Addressing Comments') return 'address-review';
    return null;
}

/**
 * item が今 autopilot の処理対象か（純粋関数）。
 * @param {object} item
 * @param {object} [opts] { paused, ctx } — ctx は Review item の付帯情報（review/hitlSignals）
 * @returns {boolean}
 */
function isActionable(item, opts = {}) {
    if (opts.paused) return false;
    return phaseForItem(item, opts.ctx || {}) !== null;
}

/**
 * 「In Progress + AI が作業中マーカー」のまま実行中の run が無い＝stall した可能性がある item か
 * （純粋関数・#816）。daemon が再起動して in-memory の running を失った／run が catch を通らず
 * 死んだ場合、Status が In Progress + AI Status=xxxing のまま誰も再 dispatch せず固まる
 * （phaseForItem は In Progress を Self-Reviewing 以外では再開しないため）。
 *
 * Self-Reviewing は次 tick で自動 dispatch（review）されるので stuck 対象外。EPIC Decomposed は
 * decompose が正常終了した EPIC の resting 状態（子の実装待ち）で、run を持たなくて当然なので
 * 対象外（#856）。AI Status が空の In Progress（人間が手で In Progress にした等）も対象外。
 * Awaiting Continuation（EPIC #906）も対象外 — checkpoint で worker が意図的に停止した
 * resting 状態で、run が無いのは正常（stuck ではなく HITL 待ち）。誤って Blocked にすると
 * checkpoint の HITL ゲートと stuck 検知の Blocked が二重化してしまう。
 * 🙋 HITL ラベル付き item も対象外（#915）— decompose/discuss 等の承認待ちは人間の番であり、
 * run が無いのは正常（stuck ではない）。
 * 実際に「実行中の run が無いか」「十分な時間が経過したか」は I/O・時間を持つ daemon 側で
 * 判定する（ここは形だけ見る）。
 * @param {object} item { status, aiStatus, hitlLabel }
 * @returns {boolean}
 */
const STUCK_EXEMPT_AI_STATUSES = new Set(['Self-Reviewing', 'EPIC Decomposed', AWAITING_CONTINUATION_STATUS]);
function isStuckCandidate(item) {
    if (!item || item.status !== 'In Progress' || isTaskItem(item)) return false;
    if (!item.aiStatus || STUCK_EXEMPT_AI_STATUSES.has(item.aiStatus)) return false;
    // Release Check（#2430）の 🧭 トラッカーは、🙋 なしなら次の tick で release-check を出すので対象外。
    // トラッカーでない item の Release Check は出口が無いので stuck として Blocked へ回す
    if (item.aiStatus === RELEASE_CHECK_AI_STATUS && hasTrackingLabel(item)) return false;
    if (item.hitlLabel) return false;
    return true;
}

/** autopilot worker の tmux セッション名接頭辞（{@link ... dispatch} の `autopilot-<phase>-<issue>`）。 */
const WORKER_SESSION_PREFIX = 'autopilot-';

/**
 * tmux セッション名の一覧から、生存中の autopilot worker の issue 番号集合を作る
 * （純粋関数・#953）。セッション名は `autopilot-<phase>-<issue>`（dispatch が命名）。
 * 末尾の数値を issue 番号として拾う。フェーズ名にハイフンを含む（`address-review`）ため
 * 中間は貪欲に食い、最後の `-<digits>` だけを issue とする。
 * @param {string[]} sessionNames tmux list-sessions の名前一覧
 * @returns {Set<number>} 生存 worker の issue 番号
 */
function liveWorkerIssuesFromSessions(sessionNames) {
    const out = new Set();
    for (const raw of sessionNames || []) {
        const name = String(raw).trim();
        if (!name.startsWith(WORKER_SESSION_PREFIX)) continue;
        const m = /-(\d+)$/.exec(name);
        if (m) out.add(Number(m[1]));
    }
    return out;
}

/**
 * In Progress + 実作業系 AI Status のまま worker が不在（stalled）の item を、対応フェーズへ
 * 再ディスパッチするために選ぶ（純粋関数・#953 の起動時孤児復帰を定常 tick へ拡張した #995）。
 *
 * 対象は In Progress かつ AI Status が {@link IN_FLIGHT_WORK_PHASE_BY_AI_STATUS} に載る
 * （= dispatch のみが設定する実作業系）item で、`liveIssues` に**含まれない**もの。dispatch は
 * 着手時に Status=In Progress / AI Status=<phase> を設定するので、worker が結果を emit せず
 * 死ぬと In Progress のまま残る。crash → 外部 supervisor による再起動では in-memory の
 * `state.running` を失うが tmux の worker セッションは生き残りうるため、生存判定は I/O 側
 * （daemon）が **in-memory running ∪ `tmux list-sessions`** のユニオンを `liveIssues` として渡す。
 *
 * **HITL の有無は問わない**: 実作業系 AI Status は dispatch のみが設定し、人間の判断待ち HITL
 * （Triaging / Decomposing / Discussing / Awaiting Continuation / EPIC Decomposed）とは AI Status
 * 集合そのもので区別できる。よってこの集合に入る item の 🙋 HITL は「人間の番」ではなく
 * **異常終了の残渣**（例: Blocked マーキングの一時失敗で Status は In Progress のまま syncFaces が
 * 🙋 だけ付けた・#972）とみなし、worker 不在なら自動再開してよい。人間が意図的に付けた HITL は
 * 上記のゲート/resting 系 AI Status を使うので、この関数の対象にはならない。実作業系フェーズの
 * hitl 結果は {@link applyResult} が Status=Blocked にするので対象外（#1310）。
 *
 * **人間が止めた Issue は除く（#3500）**: `POST /stop` で止めた Issue は `stopped` に入る。止めた直後は
 * Project が In Progress + 実作業系 AI Status のままなので、除かないと次の tick で起動し直してしまう。
 * @param {object[]} items 各 { issue, status, aiStatus }
 * @param {Set<number>} liveIssues 生存中 worker の issue 番号集合（in-memory running ∪ tmux）
 * @param {Set<number>} [stopped] 人間が止めた issue 番号（{@link pruneStopRequests} で絞ったもの）
 * @returns {{issue:number, phase:string}[]} 再ディスパッチ対象（issue + phase）
 */
function selectStalledInFlightItems(items, liveIssues, stopped) {
    const live = liveIssues || new Set();
    const stop = stopped || new Set();
    const out = [];
    for (const item of items || []) {
        if (!item || item.status !== 'In Progress' || isTaskItem(item) || isHostOnlyItem(item)) continue;
        const phase = IN_FLIGHT_WORK_PHASE_BY_AI_STATUS[item.aiStatus];
        if (!phase) continue;
        if (live.has(item.issue)) continue;
        // 人間が POST /stop で止めた Issue は、worker が居なくても起動し直さない（#3500）
        if (stop.has(item.issue)) continue;
        out.push({ issue: item.issue, phase });
    }
    return out;
}

/**
 * 人間が `POST /stop` で止めた印のうち、まだ要るものだけを残す（純粋関数・#3500）。
 *
 * 印が要るのは、item がまだ「worker の居ない実作業中」（In Progress + 実作業系 AI Status）のあいだだけ。
 * この形のままだと {@link selectStalledInFlightItems} が止まった worker とみなして起動し直す。
 * 止めた run は dispatch が Blocked + 🙋（人間ゲート）にするので、Status が動いたら印は役目を終える
 * （そのあとは 🙋 を外す・Status を動かすという人間の操作で再開する）。Project から消えた Issue の印も捨てる。
 * Blocked にする書き込みが失敗して In Progress のまま残ったときは、印が残って起動しない（人間が Status を
 * 動かすか、モニターの /inject で再開する）。
 * @param {Set<number>|null} stopped いまの印
 * @param {object[]} items Project items（各 { issue, status, aiStatus }）
 * @returns {Set<number>} 残す印
 */
function pruneStopRequests(stopped, items) {
    const out = new Set();
    if (!stopped || !stopped.size) return out;
    const byIssue = new Map((items || []).filter(Boolean).map((it) => [it.issue, it]));
    for (const issue of stopped) {
        const item = byIssue.get(issue);
        if (item && item.status === 'In Progress' && IN_FLIGHT_WORK_PHASE_BY_AI_STATUS[item.aiStatus]) out.add(issue);
    }
    return out;
}

/**
 * run が終わったあとの止めた印（純粋関数・#3500）。runner が `stopped` で終えたときだけ印を残す
 * （dispatch が Blocked + 🙋 にし、{@link pruneStopRequests} が Status の移りを見て捨てる）。
 * それ以外（`/stop` を押したときには worker が結果を書き終えていて結果を反映した・失敗した）は、止めは
 * 効いていないので印を捨てる。残すと、反映で次の実作業系フェーズ（例 implement → Self-Reviewing）を
 * 待つ形になった item を {@link selectStalledInFlightItems} が拾わず、🙋 も無いまま止まる。
 * @param {Set<number>|null} stopped いまの印
 * @param {number} issue
 * @param {string} action runPhase の結果の action
 * @returns {Set<number>} 残す印
 */
function stopRequestsAfterRun(stopped, issue, action) {
    const out = new Set(stopped || []);
    if (action !== 'stopped') out.delete(issue);
    return out;
}

/**
 * 結果の反映（{@link applyResult} 等の intents）で item が「次の実作業系フェーズを待つ」形
 * （In Progress のまま・AI Status が {@link IN_FLIGHT_WORK_PHASE_BY_AI_STATUS} に載る値）に
 * なったなら、その AI Status を返す（純粋関数・#2582）。
 *
 * 例: implement の done → In Progress + Self-Reviewing。この直後の tick では worker が居ないので
 * {@link selectStalledInFlightItems} が拾うが、それは worker が消えたのではなく、ふつうの受け渡し。
 * daemon はこの値を覚えておき、{@link classifyInFlightRecovery} で両者を分けてログに出す。
 * Status を In Progress 以外へ動かす intents は stalled 復帰の対象にならないので null。
 * @param {Array<{field:string, value:string|null}>} intents 反映した intents
 * @returns {string|null} 受け渡し先の AI Status、無ければ null
 */
function handOffAiStatusFromIntents(intents) {
    let aiStatus = null;
    for (const it of intents || []) {
        if (!it) continue;
        if (it.field === 'Status' && it.value !== 'In Progress') return null;
        if (it.field === 'AI Status') aiStatus = it.value;
    }
    return aiStatus && IN_FLIGHT_WORK_PHASE_BY_AI_STATUS[aiStatus] ? aiStatus : null;
}

/**
 * {@link selectStalledInFlightItems} が選んだ item が、ふつうの受け渡し（`'handoff'`）か、
 * 止まった worker の復帰（`'stalled'`）かを決める（純粋関数・#2582）。
 *
 * この daemon が直前に反映した結果の AI Status（{@link handOffAiStatusFromIntents}）が、いまの
 * AI Status と同じなら受け渡し。記録が無い（daemon の再起動で消えた・別の daemon が反映した）か、
 * AI Status が違えば、worker が消えたものとして stalled にする（安全側: これまでどおりの扱い）。
 * どちらでも再ディスパッチすること自体は変わらない（ログと記録の区別だけ）。
 * @param {{issue:number, aiStatus:string}} item 対象 item
 * @param {Map<number,string>|null} handOffs issue → 直前に反映した AI Status
 * @returns {'handoff'|'stalled'}
 */
function classifyInFlightRecovery(item, handOffs) {
    if (!item || !handOffs || typeof handOffs.get !== 'function') return 'stalled';
    const expected = handOffs.get(item.issue);
    return expected && expected === item.aiStatus ? 'handoff' : 'stalled';
}

/**
 * item の決定的な単一オーナーを返す（純粋関数・enroll モデル）。
 * 既定は assignee の**辞書順先頭**（複数 assignee の Issue を複数開発者の daemon が
 * 同時に拾わないための決定的なタイブレーク）。本文に `autopilot-assignee:` ディレクティブが
 * あり（{@link parseAssigneeDirective}）それが assignees に含まれていれば、そちらを優先する
 * （{@link resolveOwner}・#938）。`item.assigneeDirective` 未設定（従来の item 形）なら
 * 完全に従来と同じ挙動（後方互換）。未 assign は null（オーナー不在）。
 * @param {object} item { assignees?: string[], assigneeDirective?: string|null }
 * @returns {string|null} オーナーの GitHub login、未 assign なら null
 */
function itemOwner(item) {
    const assignees = (item && item.assignees) || [];
    return resolveOwner(assignees, item && item.assigneeDirective);
}

/**
 * enroll 判定: assignee=login で起動した daemon がこの item を処理してよいか（純粋関数）。
 * プロジェクトに携わる開発者が**個人ごとに autopilot を起動する**想定で、
 * 「自分が決定的な単一オーナー（{@link itemOwner}）」の item だけ処理する。
 * 未 assign の item は誰も拾わない（先に assign して enroll する運用）。
 * login 未設定（従来運用・単一 daemon）は全件処理する。
 * @param {object} item { assignees?: string[] }
 * @param {string|null} login 自分の GitHub login（daemon の --assignee）
 * @returns {boolean}
 */
function ownsItem(item, login) {
    if (!login) return true;
    return itemOwner(item) === login;
}

/**
 * board 表示用: login が item の Assignees の**いずれか**であるか（オーナーに限らない）
 * （純粋関数）。オーナーでない共同担当も自分の monitor で item を観察できるようにする
 * ための判定（{@link selectBoardItems} が使う・#938）。GitHub login は大文字小文字を
 * 区別しないため比較も大文字小文字を無視する。login 未指定（従来運用）は全件許可。
 * @param {object} item { assignees?: string[] }
 * @param {string|null} login 自分の GitHub login（daemon の --assignee）
 * @returns {boolean}
 */
function isAssignee(item, login) {
    if (!login) return true;
    const wanted = login.toLowerCase();
    return ((item && item.assignees) || []).some((a) => String(a).toLowerCase() === wanted);
}

/**
 * Status の表示順ランク（純粋関数）。Project Board view の列順 = Status フィールドの
 * option 定義順に合わせる。'New Item'（No Status）は Board の最左列なので先頭扱い。
 * 未知の Status は末尾。
 * @param {string} status
 * @param {string[]} statusOrder Status フィールドの option 名（定義順）
 * @returns {number}
 */
function statusRank(status, statusOrder) {
    const s = status || 'New Item';
    if (s === 'New Item') return -1;
    const idx = (statusOrder || []).indexOf(s);
    return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
}

/**
 * item の並びを Project Board view の見た目（Status 列順 + 列内は手動並び順）に揃える
 * （純粋関数）。items は `gh project item-list` の手動並び順で渡ってくる前提。
 * Array.prototype.sort は安定なので、同 Status 内の相対順（手動並び順）は保存される。
 * @param {object[]} items
 * @param {string[]} statusOrder Status フィールドの option 名（定義順）
 * @returns {object[]} 新しい配列（元は破壊しない）
 */
function orderItemsLikeBoard(items, statusOrder) {
    return [...(items || [])].sort(
        (a, b) => statusRank(a && a.status, statusOrder) - statusRank(b && b.status, statusOrder),
    );
}

/**
 * 着手すべき item を並行上限内で選ぶ（純粋関数）。
 * @param {object[]} items 各 { issue, status, aiStatus, hitlLabel, kind, assignees }
 * @param {object} opts { paused, running:Set<number>, limit, contexts, assignee, statusOrder }
 *   contexts は issue 番号 → { review, hitlSignals, pr } の map（Review item の付帯情報）。
 *   assignee を渡すと enroll フィルタ（{@link ownsItem}）が効く。
 *   statusOrder を渡すと投入順を Board view の見た目（{@link orderItemsLikeBoard}）に揃える。
 * @returns {object[]} 実行対象（issue + phase）。Review 由来は pr 番号も付く。
 */
function selectActionable(items, opts = {}) {
    const running = opts.running || new Set();
    const limit = opts.limit ?? 2;
    const contexts = opts.contexts || {};
    const ordered = opts.statusOrder ? orderItemsLikeBoard(items, opts.statusOrder) : (items || []);
    const out = [];
    for (const item of ordered) {
        if (out.length >= Math.max(0, limit - running.size)) break;
        if (running.has(item.issue)) continue;
        if (!ownsItem(item, opts.assignee)) continue;
        const ctx = contexts[item.issue] || {};
        if (!isActionable(item, { paused: opts.paused, ctx })) continue;
        out.push({ ...item, phase: phaseForItem(item, ctx), pr: ctx.pr });
    }
    return out;
}

// ---- PR projection (#794): Issue 状態を PR/Issue の面へ投影する純粋ロジック ----

/** autopilot が管理する PR/Issue に常時付ける管理ラベル */
const AUTOPILOT_LABEL = '🤖 autopilot';
/** 人間の対応待ちを示すラベル（Project HITL=Yes を投影） */
const HITL_LABEL = '🙋 HITL';
/** 後続の EPIC へ出したものの種類。書いてある動きと違う根拠があるものだけが「既存の不具合」（docs/autopilot/decision-promises.md） */
const EXISTING_BUG_LABEL = '🐞 既存の不具合';
const SPEC_CHANGE_LABEL = '📐 仕様の変更';
/** 人が分かる情報が、見えてはいけない人に見える・端末に残るもの。種類とは別に付ける（後続を始めるとき、最初に分けて先に出す） */
const PRIVACY_LABEL = '🔒 個人情報';
/**
 * 本人以外の人間レビューを必須にする PR に人間が付けるラベル。
 * 以前は worker が Bot 権限外パス（workflows 等）を個人トークンで push した PR に付けていたが、
 * ラベルは CI を止めないので、その経路を無くした（脅威 T11・#2902）。autopilot は付けも外しもしない。
 */
const HUMAN_REVIEW_LABEL = '👥 human-review-required';
/**
 * `autopilot-after:` の先行 Issue がまだ完了しておらず、ゲートで着手を待たされている
 * ことを示すラベル。GitHub Projects の view で「他 Issue 待ち」を一目で判別できるようにする。
 * daemon が依存状態に合わせて**毎 tick 動的に付け外し**する（先行 Close で自動除去 →
 * 次 tick で着手）。静的に一度付けるのではなく 🧭 tracking 同様に状態から都度導出するのは、
 * 依存が解決したときに自動で外す必要があるため。
 */
const WAITING_LABEL = '⏳ waiting';
/**
 * 「リリース後の作業」の sub-issue に人間（または decompose）が付けるラベル。これだけが残っていれば、
 * 子が全部済んだとみなしてリリース確認に入る（release-check.js）。本文のディレクティブにしなかったのは、
 * ボードが既に持っているラベルで判定でき、sub-issue の本文を読みに行かなくて済むから（API 予算・github-api.md）。
 * 人間待ちの理由（{@link humanWaitReason}）でも使うので、ラベルの定数をまとめる phases.js に置く。
 */
const AFTER_RELEASE_LABEL = '🚀 after-release';
/**
 * 要件の相談・調査中（Spike）を示すラベル（#1315）。技術調査に加え、要件が決まっていないときに
 * 人間と決めきる行動も Spike とみなす。GitHub のラベル絞り込みで「相談中」を探せるようにする。
 * ⏳ waiting と同じく daemon が**状態から毎 tick 導出**して付け外しする（{@link isSpikeItem}）。
 * 人間が手で付けたものは扱わない（導出結果が正。条件を満たさなければ外す）。
 */
const SPIKE_LABEL = '🔬 spike';
/**
 * infra（`infra/**` の CDK プロジェクト）だけを変える Issue に付けるラベル。
 * infra は GUI と別の sub-issue に分け、**後方互換な変更だけ**を develop へ先行マージする。
 * develop へのマージで `Deploy Infra` workflow が stg → prod へ出し、**prod デプロイの成功で
 * workflow がこの Issue を閉じる**。後続の GUI Issue（`autopilot-after: #<infra>`）は stg と prod に
 * API が載ってから動き出すので、ブランチプレビュー（`preview.smalruby.app`。stg API を見る）で確認できる。
 * そのため、このラベルの Issue は Project の終端（merge で Close）では「完了」とみなさず、
 * GitHub で closed になったときだけ完了とする（{@link unresolvedAfterIssues} の closedOnly）。
 * 付けるのは Issue を作る側（decompose / 人間）。daemon は読むだけで付け外ししない。
 */
const INFRA_LABEL = '🧱 infra';

/** Bot（GitHub App）に書き込み権限が無いパスのパターン（bin/autopilot-push と対） */
const PROTECTED_PATH_PATTERNS = [/^\.github\/workflows\//, /^\.github\/actions\//];

/**
 * 変更ファイル一覧から Bot 権限外パスを抽出する（純粋関数）。
 * 1 つでも含まれる場合、worker は push しない（`bin/autopilot-push` が断り、HITL で人間に返す・#2902）。
 * @param {string[]} files 変更ファイルパス（repo 相対）
 * @returns {string[]} 権限外パスに該当するファイル
 */
function protectedPaths(files) {
    return (files || []).filter((f) => PROTECTED_PATH_PATTERNS.some((re) => re.test(f)));
}

/**
 * 変更ファイルのパスプレフィックスから `.claude/rules/<area>/` のエリア名へのマッピング（#921）。
 * `touchedRuleAreas` が使う。ルート直下の一般規約（code-style.md 等）は領域に関わらず常に
 * 対象なのでここには含めない（レビュープロンプト側で常時読む前提）。
 */
const RULE_AREA_PATH_PREFIXES = [
    ['packages/scratch-gui/', 'scratch-gui'],
    ['packages/scratch-vm/', 'scratch-vm'],
    ['packages/scratch-render/', 'scratch-render'],
    ['packages/scratch-svg-renderer/', 'scratch-svg-renderer'],
    ['packages/task-herder/', 'task-herder'],
    ['infra/', 'infra'],
    ['ruby/', 'ruby'],
    ['tools/autopilot/', 'autopilot'],
    ['bin/autopilot-', 'autopilot'],
    ['bin/bot-', 'autopilot'],
];

/**
 * 変更ファイル一覧から、レビュー時に読むべき `.claude/rules/<area>/` のエリア名を導く（純粋関数）。
 * どの area にも当たらないファイル（ルート直下のスクリプト等）は無視する（ルート直下の一般規約は
 * 常に読む前提でここでは扱わない）。
 * @param {string[]} files 変更ファイルパス（repo 相対）
 * @returns {string[]} `.claude/rules/` 配下のディレクトリ名（重複無し・出現順）
 */
function touchedRuleAreas(files) {
    const areas = [];
    for (const f of files || []) {
        if (!f) continue;
        for (const [prefix, area] of RULE_AREA_PATH_PREFIXES) {
            if (f.startsWith(prefix)) {
                if (!areas.includes(area)) areas.push(area);
                break;
            }
        }
    }
    return areas;
}

/**
 * `.claude/rules/*.md` の frontmatter の `paths:` を読む（純粋関数）。
 * paths の無いルールはどのセッションでも読み込まれるので、ここでは空配列を返す。
 * @param {string} text ルールのファイルの中身
 * @returns {string[]} glob（repo の root からの相対）
 */
function rulePathPatterns(text) {
    const m = String(text || '').match(/^---\n([\s\S]*?)\n---\n/);
    if (!m) return [];
    const block = m[1].split('description:')[0];
    if (!/^paths:$/m.test(block)) return [];
    return [...block.matchAll(/^ {2}- "([^"\n]+)"$/gm)].map((x) => x[1]);
}

/**
 * 変更ファイルに `paths:` が合うルールを選ぶ（純粋関数）。
 * paths 付きのルールは、Claude Code が合うファイルを Read / Edit したときにしか読み込まない。
 * レビューは差分を `gh pr diff` で読むのでファイルを Read せず、`touchedRuleAreas` の分野の
 * フォルダだけでは、ほかのフォルダにあるルール（scratch-vm のメッシュの変更に対する
 * `scratch-gui/mesh.md` など）が抜ける。それを補う。
 * @param {string[]} files 変更ファイル（repo 相対）
 * @param {{file:string, patterns:string[]}[]} rules ルールのファイルと `rulePathPatterns` の結果
 * @returns {string[]} 読むべきルールのファイル（rules の順・重複無し）
 */
function scopedRuleFilesFor(files, rules) {
    const changed = (files || []).filter(Boolean);
    return (rules || [])
        .filter((r) => (r.patterns || []).some((p) => changed.some((f) => matchesGlob(f, p.replace(/\/$/, '')))))
        .map((r) => r.file);
}

/**
 * sub-issue に分解済みの親（トラッカー）を示すラベル。
 * 「作業 item かどうか」を毎 tick GitHub に問い合わせて判定するコストを避け、
 * ラベル 1 つで merge 検知・PR 投影・DoD 引き継ぎ・フェーズ選択から除外できるようにする。
 * daemon が Kind=EPIC の item に自動付与するほか、人間が手動で付けて
 * 任意の Issue をトラッカー扱いにもできる（外せば作業 item に戻る）。
 */
const TRACKING_LABEL = '🧭 tracking';

/**
 * 外の人の文に当たって止めた Issue の印（outside-text.js）。ホストの AI と人間が続ける。付いているあいだは、
 * 🙋 を外しても autopilot は拾わない（{@link phaseForItem}）。付けるのは daemon、外すのは人間。
 */
const HOST_ONLY_LABEL = '🖥 ホストで続ける';

/** ホストで続ける Issue か（純粋関数） */
function isHostOnlyItem(item) {
    return Boolean(item) && Array.isArray(item.labels) && item.labels.includes(HOST_ONLY_LABEL);
}

/**
 * item がトラッカー（sub-issue に分解済みの親 = 作業 item ではない）か（純粋関数）。
 * Kind=EPIC または 🧭 tracking ラベルで判定する。Kind=Task は 🧭 が付いていてもトラッカーにしない
 * （リリース確認・トラッカーの sticky の対象にしないため・#4642）。
 * @param {object} item { kind, labels }
 * @returns {boolean}
 */
function isTrackerItem(item) {
    if (!item || isTaskItem(item)) return false;
    if (item.kind === 'EPIC') return true;
    return hasTrackingLabel(item);
}

/**
 * item に 🧭 tracking ラベルが付いているか（純粋関数）。
 * {@link isTrackerItem} と違い Kind は見ない（フェーズ選択では「未分解の EPIC は
 * decompose 対象」なので、Kind=EPIC だけではフェーズ対象から外さない）。
 * @param {object} item { labels }
 * @returns {boolean}
 */
function hasTrackingLabel(item) {
    return Boolean(item) && Array.isArray(item.labels) && item.labels.includes(TRACKING_LABEL);
}

/**
 * ⏳ waiting ラベルを付けるか外すかを決める（純粋関数）。
 * 依存待ちなのにラベルが無ければ 'add'、依存が解決したのにラベルが残っていれば 'remove'、
 * どちらでもなければ null（無操作）。
 * @param {boolean} hasLabel 現在 ⏳ waiting が付いているか
 * @param {boolean} waiting autopilot-after 依存が未完了か（true=まだ待ち）
 * @returns {'add'|'remove'|null}
 */
function waitingLabelAction(hasLabel, waiting) {
    if (waiting && !hasLabel) return 'add';
    if (!waiting && hasLabel) return 'remove';
    return null;
}

/** 🙋 があっても ⏳ を付け外しする Status（#2970）。ゴーサイン待ちと人間の作業 */
const HITL_AFTER_WAIT_STATUSES = new Set(['Sprint Backlog', 'Backlog']);

/**
 * 🙋 が付いていて着手の候補（{@link selectActionable}）に入らないが、`autopilot-after` の依存を見て
 * ⏳ waiting を付け外しする item（純粋関数・#2970）。
 * 🙋 の item は {@link phaseForItem} が null を返すので候補に入らず、依存が開いていても ⏳ が付かなかった。
 * そのため、モニターでは「人間の番」（ゴーサイン・人間の作業）に出て、人間が依存の済む前に進めてしまった。
 * 対象はゴーサイン待ち（Sprint Backlog）と人間の作業（Backlog）だけ。🧭 トラッカー・実行中・担当外は除く。
 * 🙋 は外さない（表示と ⏳ だけを変える）。
 * @param {object[]} items Project items
 * @param {object} [opts] { running: Set<number>, assignee: string }
 * @returns {object[]}
 */
function selectHitlAfterWaitItems(items, opts = {}) {
    const running = opts.running || new Set();
    return (items || []).filter((it) => it && it.hitlLabel && HITL_AFTER_WAIT_STATUSES.has(it.status)
        && !hasTrackingLabel(it) && !running.has(it.issue) && ownsItem(it, opts.assignee));
}

/**
 * ⏳ waiting が残っているのに、付け外しを判定する側（着手の候補 {@link selectActionable} と
 * 🙋 の依存待ち {@link selectHitlAfterWaitItems}）のどちらにも入らない item を選ぶ（純粋関数・#2972）。
 * 人間が ⏳ の item をほかの Status（セッションで始めた In Progress・そのあとの Review など）へ動かすと、
 * どちらの側も見なくなり、依存が閉じても ⏳ が外れずに残る。依存を待つ Status ではもう無いので、外してよい。
 * 実行中（worker が着手した時点で外れている）・🧭 トラッカー・担当外は触らない。
 * 一時停止中は tick が先に返るので、ここに来ない（まとめて外れることはない）。
 * @param {object[]} items Project items
 * @param {object} [opts] { running: Set<number>, assignee: string, handled: Set<number>（候補と 🙋 の依存待ちの番号） }
 * @returns {object[]}
 */
function selectStaleWaitingItems(items, opts = {}) {
    const running = opts.running || new Set();
    const handled = opts.handled || new Set();
    return (items || []).filter((it) => it && Array.isArray(it.labels) && it.labels.includes(WAITING_LABEL)
        && !handled.has(it.issue) && !hasTrackingLabel(it) && !running.has(it.issue) && ownsItem(it, opts.assignee));
}

/**
 * 実装前に質問を出して 🙋 で止まるフェーズの AI Status（#1315）。triage の提案 HITL は
 * In Progress/Triaging のまま、understand の質問 HITL は Blocked/Understanding になる（#1310）。
 */
const SPIKE_QUESTION_AI_STATUSES = new Set(['Triaging', 'Understanding']);

/**
 * item が要件の相談・調査中（Spike）か（純粋関数・#1315）。
 * - AI Status=Discussing（triage が方針案を出して回答を待つ・人間が 🙋 を外して discuss が
 *   走る直前も含む）
 * - triage / understand が質問を出して 🙋 で止まっている（実装前に人間の答えを待つ）
 * Blocked は understand の質問待ちだけ Spike（triage / discuss の Blocked は run 失敗 = 障害）。
 * 終端（Close / Done）・Icebox では常に false（閉じたら外す）。implement 以降の AI Status は
 * 上の集合に入らないので、実装に進めば自動で false になる。
 * @param {object} item { status, aiStatus, hitlLabel }
 * @returns {boolean}
 */
function isSpikeItem(item) {
    if (!item || isTaskItem(item)) return false;
    const status = item.status || 'New Item';
    if (TERMINAL_STATUSES.has(status) || status === 'Icebox') return false;
    // run 失敗（markBlocked / signal=error）は AI Status を残したまま Blocked にするので、
    // Blocked を質問待ちとみなすのは質問の hitl で Blocked に回る understand だけ（#1310）。
    // triage / discuss の質問・方針案は Blocked にならないため、Blocked なら障害として扱う。
    if (status === 'Blocked' && item.aiStatus !== 'Understanding') return false;
    if (item.aiStatus === 'Discussing') return true;
    return Boolean(item.hitlLabel) && SPIKE_QUESTION_AI_STATUSES.has(item.aiStatus);
}

/**
 * 🔬 spike ラベルを付けるか外すかを決める（純粋関数・#1315）。{@link waitingLabelAction} と同形。
 * @param {object} item
 * @param {boolean} hasLabel 現在 🔬 spike が付いているか
 * @returns {'add'|'remove'|null}
 */
function spikeLabelAction(item, hasLabel) {
    return waitingLabelAction(hasLabel, isSpikeItem(item));
}

/**
 * 人間待ちの理由（表示順）。{@link humanWaitReason} が返す key と、モニタ・sticky の表示文言。
 * モニタには JSON で埋め込むので、値は JSON 化できるものだけにする。
 */
const HUMAN_WAIT_REASONS = [
    { key: 'spike', icon: '🔬', label: 'Spike・回答待ち', detail: '要件の相談中。あなたの回答を待っています' },
    { key: 'review', icon: '👀', label: 'レビュー待ち', detail: 'あなたのレビューを待っています' },
    { key: 'dod', icon: '✅', label: 'DoD の確認待ち', detail: '動作確認（DoD）を待っています' },
    { key: 'release', icon: '🚀', label: 'リリース確認待ち', detail: 'EPIC のプレビューでの確認を待っています' },
    { key: 'blocked', icon: '🧱', label: 'Blocked（障害）', detail: '障害の対処を待っています' },
    { key: 'waiting', icon: '⏳', label: '依存待ち', detail: '先に済ませるもの（autopilot-after・リリース）を待っています' },
    { key: 'continue', icon: '⏯', label: '続きの確認', detail: '時間切れで区切った作業を続けてよいかを待っています' },
    { key: 'epic', icon: '🧭', label: 'EPIC の見守り', detail: '分解済みの EPIC。子が全部済んだら確かめて閉じます' },
    { key: 'go', icon: '▶', label: 'ゴーサイン待ち', detail: '実装を始めてよいかのゴーサインを待っています' },
    { key: 'decompose', icon: '✂', label: '分解待ち', detail: 'まだ分解していない EPIC。分解を始めるかを待っています' },
    { key: 'hand', icon: '✋', label: '人間の作業', detail: 'AI にはできない作業。済んだら閉じます' },
    { key: 'other', icon: '🙋', label: 'そのほか', detail: 'あなたの対応を待っています' },
];

/**
 * 人間が「何待ちで止まっているか」を 1 つに決める（純粋関数・#1315）。
 * 🙋 の item は Spike → Review → DoD → リリース確認 → Blocked → 依存待ち（⏳・🚀 after-release）→ 続きの確認 →
 * EPIC の見守り → ゴーサイン → 分解 → 人間の作業 → そのほか の順で最初に当たる理由。
 * 「作業机」の「すること」（human-action.js の humanAction）と同じ分け方にそろえ、そのほか を減らす（#2466）。
 * 🙋 が無い item は依存待ち（⏳ waiting）だけを返し、ほかは null（人間待ちではない）。
 * @param {object} item { status, aiStatus, hitlLabel, labels }
 * @returns {string|null} {@link HUMAN_WAIT_REASONS} の key または null
 */
function humanWaitReason(item) {
    if (!item) return null;
    const status = item.status || 'New Item';
    if (TERMINAL_STATUSES.has(status) || status === 'Icebox') return null;
    const waiting = Array.isArray(item.labels) && item.labels.includes(WAITING_LABEL);
    if (!item.hitlLabel) return waiting ? 'waiting' : null;
    const afterRelease = Array.isArray(item.labels) && item.labels.includes(AFTER_RELEASE_LABEL);
    // Kind=Task は 🙋 を外しても AI が進まない（#4642）。レビュー待ち・ゴーサイン待ちにせず、人間の作業とする
    if (isTaskItem(item)) return waiting || afterRelease ? 'waiting' : 'hand';
    if (isSpikeItem(item)) return 'spike';
    if (status === 'Review') return 'review';
    if (status === 'DoD') return 'dod';
    if (status === 'In Progress' && item.aiStatus === RELEASE_CHECK_AI_STATUS) return 'release';
    if (status === 'Blocked') return 'blocked';
    // 🚀 after-release はリリースを待っているだけで、人間の番ではない（依存待ちと同じ扱い）
    if (waiting || afterRelease) return 'waiting';
    if (item.aiStatus === AWAITING_CONTINUATION_STATUS) return 'continue';
    if (hasTrackingLabel(item) || item.aiStatus === 'EPIC Decomposed') return 'epic';
    if (status === 'Sprint Backlog') return 'go';
    if (status === 'Backlog') return item.kind === 'EPIC' ? 'decompose' : 'hand';
    return 'other';
}

/**
 * 人間待ちの item で、人間に開いてほしいページの URL（純粋関数・#1315）。
 * レビュー / DoD は open な PR（無ければ Issue）、それ以外は Issue。コメント単位のリンクは
 * 取得済みデータに無いので作らない（毎 tick の読み取りを増やさない・github-api.md）。
 * @param {string|null} reason {@link humanWaitReason} の戻り
 * @param {string} issueUrl
 * @param {Array<{number: number, state: string}>} prs board enrichment の PR
 * @param {string} repoUrl `https://github.com/<owner>/<repo>`
 * @returns {string|null}
 */
function humanWaitUrl(reason, issueUrl, prs, repoUrl) {
    if (!reason) return null;
    if (reason === 'review' || reason === 'dod') {
        const open = (prs || []).find((p) => p && p.state === 'OPEN');
        if (open) return `${repoUrl}/pull/${open.number}`;
    }
    return issueUrl;
}

/**
 * board item を人間待ちの理由ごとにまとめる（純粋関数・#1315）。空の理由は出さない。
 * モニタへ `fn.toString()` で埋め込むため、外の定数を参照しない（reasons は引数で受ける）。
 * @param {object[]} items board item（waitReason を含む）
 * @param {object[]} reasons HUMAN_WAIT_REASONS
 * @returns {Array<{key: string, icon: string, label: string, detail: string, items: object[]}>}
 */
function humanWaitGroups(items, reasons) {
    return (reasons || [])
        .map((r) => Object.assign({}, r, { items: (items || []).filter((it) => it && it.waitReason === r.key) }))
        .filter((g) => g.items.length > 0);
}

/**
 * モニタ一覧の上に置く「人間待ち」のまとめ HTML（純粋関数・#1315）。人間待ちが無ければ空文字。
 * モニタへ埋め込むため自己完結（{@link humanWaitGroups} だけを呼ぶ）。
 * @param {object[]} items board item（waitReason / waitUrl / url / title を含む）
 * @param {object[]} reasons HUMAN_WAIT_REASONS
 * @returns {string}
 */
function renderHumanWaitsHtml(items, reasons) {
    const e = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const u = (s) => (typeof s === 'string' && /^https:\/\/[^\s]+$/i.test(s) ? s : '#'); // href は https だけ（safeHref と同じ・#2903）
    const groups = humanWaitGroups(items, reasons);
    if (!groups.length) return '';
    const rows = groups.map((g) => '<div class="hw-group" data-wait-reason="' + e(g.key) + '">'
        + '<b>' + e(g.icon) + ' ' + e(g.label) + '</b> <span class="hw-count">' + g.items.length + ' 件</span> '
        + g.items.map((it) => '<a target="_blank" rel="noopener" href="' + e(u(it.waitUrl || it.url))
            + '" title="' + e(it.title) + '">#' + e(it.issue) + '</a>').join(' ')
        + '</div>');
    return '<div class="human-waits" data-testid="human-waits"><span class="hw-title">🙋 人間待ち</span>'
        + rows.join('') + '</div>';
}

/**
 * sticky ステータスコメントの識別マーカー（bot が1コメントを upsert し続ける目印）。
 * コントラクト `docs/autopilot/autonomous-contract.md` §2/§7 が規定する正準マーカー。
 */
const STICKY_MARKER = '<!-- autopilot-sticky-status -->';
/**
 * 過去の実装（daemon #794 の PR 同期）が使っていた旧マーカー。
 * 検出時は正準マーカーへ集約するため、引き続きマッチ対象に含める（#809）。
 */
const LEGACY_STICKY_MARKERS = ['<!-- autopilot:sticky -->'];
/** 検出に使う全マーカー（正準 + 旧）。upsert はこのいずれかにマッチした既存コメントを吸収する。 */
const STICKY_MARKERS = [STICKY_MARKER, ...LEGACY_STICKY_MARKERS];

/**
 * コメント本文が sticky ステータスコメントか判定する（純粋関数）。
 * 正準・旧いずれのマーカーにもマッチする（#809: マーカー不一致による重複投稿の防止）。
 * @param {string} body コメント本文
 * @returns {boolean}
 */
function isStickyComment(body) {
    if (!body) return false;
    return STICKY_MARKERS.some((m) => body.includes(m));
}

/**
 * コメント一覧から sticky ステータスコメントの id を抽出する（純粋関数）。
 * 返る順序は入力順。先頭を残して残りは重複として集約する想定（upsert 側で処理）。
 * @param {Array<{id: *, body: string}>} comments
 * @returns {Array<*>} マッチしたコメントの id 配列
 */
function selectStickyCommentIds(comments) {
    return selectMarkedCommentIds(comments, STICKY_MARKERS);
}

/**
 * コメント一覧から任意マーカーを含むコメントの id を抽出する（純粋関数・汎用版）。
 * @param {Array<{id: *, body: string}>} comments
 * @param {string[]} markers いずれかを含めばマッチ
 * @returns {Array<*>} マッチしたコメントの id 配列（入力順）
 */
function selectMarkedCommentIds(comments, markers) {
    const ms = markers || [];
    return (comments || [])
        .filter((c) => c && c.body && ms.some((m) => c.body.includes(m)))
        .map((c) => c.id);
}

/**
 * コメント一覧から任意マーカーを含むコメントを {id, body} のまま抽出する（純粋関数）。
 * {@link selectMarkedCommentIds} の object 版。body は「内容が変わったときだけ書く」判定
 * （{@link stickyUpsertPlan}）に使う。
 * @param {Array<{id: *, body: string}>} comments
 * @param {string[]} markers いずれかを含めばマッチ
 * @returns {Array<{id: *, body: string}>}
 */
function selectMarkedComments(comments, markers) {
    const ms = markers || [];
    return (comments || []).filter((c) => c && c.body && ms.some((m) => c.body.includes(m)));
}

/**
 * sticky upsert の実行計画を立てる（純粋関数・書き込み削減）。
 * 既存の先頭コメントと本文が**同一なら PATCH をスキップ**する（毎 tick の同内容
 * 書き換えはレート予算の無駄遣い）。重複は従来どおり先頭に集約して残りを削除する。
 * @param {Array<{id: *, body: string}>} matched マーカーにマッチした既存コメント（入力順）
 * @param {string} body 新しい本文
 * @returns {{action: 'post'|'patch'|'skip', keepId: *|null, deleteIds: Array<*>}}
 */
function stickyUpsertPlan(matched, body) {
    const list = matched || [];
    if (!list.length) return { action: 'post', keepId: null, deleteIds: [] };
    const [keep, ...dupes] = list;
    return {
        action: keep.body === body ? 'skip' : 'patch',
        keepId: keep.id,
        deleteIds: dupes.map((d) => d.id),
    };
}

/**
 * 対応 PR リンク sticky（Issue 側）の識別マーカー。
 * 非デフォルト base 宛て PR は GitHub の Development 欄・`Closes #N` リンクに出ないため、
 * Issue から対応 PR へ辿れるように daemon が 1 コメントを upsert する。
 */
const PR_LINK_MARKER = '<!-- autopilot-pr-link -->';

/**
 * Issue に対応 PR リンク sticky を投稿すべきか（純粋関数）。
 * **base 非デフォルト時のみ** true（デフォルト base 宛ては GitHub の Development 欄に
 * 自動表示されるため、重複情報のコメントを増やさない）。
 * @param {object} pr { number, base }（base は PR の baseRefName）
 * @param {string} [defaultBase] 既定 develop
 * @returns {boolean}
 */
function needsPrLinkSticky(pr, defaultBase = DEFAULT_BASE_BRANCH) {
    return Boolean(pr && pr.base && pr.base !== defaultBase);
}

/**
 * 対応 PR リンク sticky の本文を組み立てる（純粋関数）。
 * @param {object} pr { number, base }
 * @param {string} [repo] `owner/name`（リンク生成用。省略時は `#N` 参照のみ）
 * @returns {string}
 */
function renderPrLinkSticky(pr, repo) {
    const link = repo ? `https://github.com/${repo}/pull/${pr.number}` : `#${pr.number}`;
    return [
        PR_LINK_MARKER,
        `🤖 **対応 PR**: ${link} （base: \`${pr.base}\`）`,
        '',
        '_この PR は非デフォルト base 宛てのため GitHub の Development 欄に表示されません。'
            + 'このコメントは autopilot が管理します（編集しないでください）。_',
    ].join('\n');
}

/**
 * PR 投影を行う対象 Status（= 連携 PR が存在しうる post-PR ステータス）。
 * New Item/Backlog/Sprint Backlog はまだ PR が無い、Close/Done は終端なので除外。
 * Blocked は PR がある状態で HITL=Yes になるため含める。
 */
const PR_SYNC_STATUSES = new Set(['In Progress', 'Review', 'DoD', 'Blocked']);

/**
 * PR を Ready for review にすべき Status（= 人間が見る段階）。
 * これ以外（In Progress 等の AI 作業中）は Draft に保つ（#815）。
 * Draft/Ready は「いま AI が作業中か / 人間が見る番か」を Status で表す（HITL ラベルでは
 * 表さない）。Review で人間が approve しつつ 🙋 を外しても Status は Review のまま →
 * Ready を維持する（旧実装は HITL ラベル基準で、解除のたびに Draft へ戻すバグがあった）。
 * Blocked も人間が PR を見て対処する段階なので Ready にする。
 */
const READY_STATUSES = new Set(['Review', 'DoD', 'Close', 'Blocked']);

/**
 * PR 投影の対象 item を選ぶ（純粋関数）。トラッカー（EPIC / 🧭 tracking）と Kind=Task は
 * 実装 PR を持たないので除外。
 * @param {object[]} items
 * @returns {object[]}
 */
function selectPrSyncCandidates(items) {
    return (items || []).filter(
        (it) => it && !isTrackerItem(it) && !isTaskItem(it) && PR_SYNC_STATUSES.has(it.status),
    );
}

/**
 * PR は AI 作業中（In Progress 等）は Draft、人間が見る段階（Review/DoD/Close/Blocked）で
 * Ready for review にする。判定は **Status 基準**（#815）。
 *
 * 旧実装は 🙋 HITL ラベル基準だったため、Review 中に人間が approve して 🙋 を外した
 * （= AI に差し戻した）瞬間に Draft へ戻り、approved な PR が Draft のまま merge されない
 * バグ（#808）があった。Status は解除では変わらない（Review のまま）ので Ready を維持できる。
 * @param {object} item { status }
 * @returns {boolean} Draft であるべきか
 */
function desiredDraft(item) {
    return !READY_STATUSES.has(item && item.status);
}

/**
 * 現在の draft 状態と望ましい状態を比べ、必要な操作を返す（冪等。差分が無ければ null）。
 * @param {boolean} currentIsDraft
 * @param {object} item
 * @returns {'draft'|'ready'|null}
 */
function draftAction(currentIsDraft, item) {
    const want = desiredDraft(item);
    if (Boolean(currentIsDraft) === want) return null;
    return want ? 'draft' : 'ready';
}

/**
 * item が人間ゲート状態（daemon が解除シグナルの付帯情報を集めるべき状態）か（純粋関数）。
 * Review / DoD（{@link HUMAN_GATE_STATUSES}）、Blocked（人間の対処待ち）、実装前ディスカッション
 * （New Item / Backlog + AI Status=Discussing）が該当し、{@link phaseForItem} が
 * {@link isGateReleased} で出口を決める状態と対になっている。
 *
 * 判定を daemon 側に置くとゲート状態を増やしたとき ctx 収集だけ漏れて「解除しても再開しない」
 * 固着を生むため、phaseForItem と同じファイルに置いて一緒に更新できるようにする（#1130 の
 * ラベル判定二重定義と同じ轍を踏まないため）。checkpoint（Awaiting Continuation）は
 * continuation ファイル由来の別経路で ctx を集めるのでここには含めない。
 * @param {object} item { status, aiStatus }
 * @returns {boolean}
 */
function isGateItem(item) {
    if (!item || isTaskItem(item)) return false;
    const status = item.status || 'New Item';
    if (HUMAN_GATE_STATUSES.has(status) || status === 'Blocked') return true;
    return (status === 'New Item' || status === 'Backlog') && item.aiStatus === 'Discussing';
}

/**
 * item が「HITL ラベルが解除ジェスチャを兼ねる」steady-state ゲート状態か（純粋関数）。
 * Review / DoD（Status 基準）に加え、Awaiting Continuation（In Progress + AI Status 基準・
 * EPIC #906）もここに含める。含めないと、checkpoint 中に人間が PR 側の 🙋 だけ外しても
 * 次の per-tick 同期で Issue 側の値に合わせて再付与され、解除ジェスチャが潰れてしまう。
 * @param {object} item { status, aiStatus }
 * @returns {boolean}
 */
function isSteadyStateHitlGate(item) {
    if (!item) return false;
    if (HUMAN_GATE_STATUSES.has(item.status)) return true;
    return item.status === 'In Progress' && item.aiStatus === AWAITING_CONTINUATION_STATUS;
}

/**
 * 🙋 HITL ラベルの操作を決める（純粋関数）。
 *
 * HITL の真実は 🙋 ラベルそのもの（#813）。canonical は Issue の 🙋 ラベル（item.hitlLabel）で、
 * per-tick 同期は PR 面をそこへ合わせる。ただし Review / DoD / Awaiting Continuation 中の HITL
 * ラベルは「人間の解除ジェスチャ」を兼ねるため（{@link isSteadyStateHitlGate}）、steady-state
 * （force でない per-tick 同期）では人間が外したラベルを**再付与しない**（= 解除シグナルを潰さ
 * ない・#821 で DoD も対象）。Review/DoD/Awaiting Continuation へ渡す権威的な遷移・merge 後の
 * 解除は force=true で明示する。
 *
 * monitorReleased=true（モニターの「答えて先へ進める」で daemon が 🙋 を外した・まだ worker を
 * 起こしていない）の steady-state 同期は、古い item（hitlLabel=true のまま）から付け直さない。
 * force の権威的な遷移（worker の結果を受けた同期）はこれまでどおり付ける。
 * @param {object} item { status, aiStatus, hitlLabel }
 * @param {boolean} present 現在その面にラベルが付いているか
 * @param {object} [opts] { force, monitorReleased }
 * @returns {'add'|'remove'|null}
 */
function hitlLabelAction(item, present, opts = {}) {
    const want = Boolean(item && item.hitlLabel) && !(opts.monitorReleased && !opts.force);
    if (isSteadyStateHitlGate(item) && !opts.force) {
        // steady-state: No への正規化（除去）だけ許可。Yes の再付与はしない。
        return !want && present ? 'remove' : null;
    }
    if (want) return present ? null : 'add';
    return present ? 'remove' : null;
}

/**
 * Issue/PR のラベルを Project 状態へ合わせる差分を返す（純粋関数）。
 * autopilot ラベルは常時担保し、HITL ラベルは {@link hitlLabelAction} に従う。
 * @param {object} item
 * @param {string[]} currentLabels 現在付いているラベル名
 * @param {object} [opts] { force, skipHitl, skipSpike } — skipHitl=true は 🙋 を一切扱わない
 *   （label healing 用。{@link healingLabelActions}）。skipSpike=true は 🔬 spike を扱わない（PR 面）
 * @returns {{add: string[], remove: string[]}}
 */
function labelActions(item, currentLabels, opts = {}) {
    const cur = currentLabels || [];
    const add = [];
    const remove = [];
    if (!cur.includes(AUTOPILOT_LABEL)) add.push(AUTOPILOT_LABEL);
    // 🧭 tracking は **分解済み**（sub-issue を持つ）Kind=EPIC にだけ担保する。未分解の EPIC に
    // 付けると phaseForItem（hasTrackingLabel）が decompose の前に作業対象から除外してしまい、
    // 分解が永久に走らないデッドロックになる（#680/#681 が着手できなかった原因）。
    // 子の数だけで決めない: 分解の前に作った Issue が先に子に付いていると、同じデッドロックになる（#5553）。
    // 自動では外さない（人間が手動で付けたトラッカー指定を潰さない）。
    const decomposed = Boolean(item && item.subIssues && item.subIssues.total > 0) && !epicUnsplit(item);
    if (item && item.kind === 'EPIC' && decomposed && !cur.includes(TRACKING_LABEL)) add.push(TRACKING_LABEL);
    // 🔬 spike は状態から毎回導出して付け外しする（#1315）。PR 面には付けない（skipSpike）。
    if (!opts.skipSpike) {
        const s = spikeLabelAction(item, cur.includes(SPIKE_LABEL));
        if (s === 'add') add.push(SPIKE_LABEL);
        else if (s === 'remove') remove.push(SPIKE_LABEL);
    }
    if (opts.skipHitl) return { add, remove };
    const h = hitlLabelAction(item, cur.includes(HITL_LABEL), opts);
    if (h === 'add') add.push(HITL_LABEL);
    else if (h === 'remove') remove.push(HITL_LABEL);
    return { add, remove };
}

/**
 * label healing（daemon が毎 tick 行う「管理対象ラベルの担保」）で付けるラベル差分（純粋関数）。
 *
 * 判定は {@link labelActions} に一本化する — daemon 側で同じ判定を再実装すると、`decomposed`
 * ガードのような後付けの修正が片方の経路にしか当たらない（#1130 = #680/#681 の再発）。
 * 🙋 HITL は healing の責務外（`skipHitl`）: 人間が外した 🙋 は「ゲート解除シグナル」なので、
 * healing が再付与すると人間ゲートで固着する。🙋 の同期は面投影（syncFacesForItem）が行う。
 * @param {object} item { kind, status, subIssues }
 * @param {string[]} currentLabels 現在付いているラベル名
 * @returns {{add: string[], remove: string[]}}
 */
function healingLabelActions(item, currentLabels) {
    // 終端の item は 🔬 spike を外すだけ（閉じたら外す・#1315）。🤖 autopilot は足し直さない。
    if (item && TERMINAL_STATUSES.has(item.status)) {
        return { add: [], remove: (currentLabels || []).includes(SPIKE_LABEL) ? [SPIKE_LABEL] : [] };
    }
    return labelActions(item, currentLabels, { skipHitl: true });
}

/**
 * label healing の対象 item を選ぶ（純粋関数）。終端 Status は問い合わせ対象外（API 予算規約）、
 * 実行中の item は live phase が所有するので触らない。ただし終端でも 🔬 spike が残っている item は
 * 外すために選ぶ（item-list の labels で判定でき、追加の読み取りは要らない・#1315）。
 * @param {object[]} items
 * @param {{has: Function}} running 実行中 issue の Map/Set
 * @returns {object[]}
 */
function selectLabelHealingItems(items, running) {
    const isRunning = (n) => Boolean(running && running.has(n));
    return (items || []).filter(
        (it) => it && !isRunning(it.issue) && (!TERMINAL_STATUSES.has(it.status)
            || (Array.isArray(it.labels) && it.labels.includes(SPIKE_LABEL))),
    );
}

/**
 * 🧭 tracking の担保判定に sub-issue 件数が要る item の issue 番号を返す（純粋関数）。
 * Project の item-list は sub-issue 件数を返さないため、`labelActions` の `decomposed` ガードを
 * daemon 経路でも効かせるには件数の補完が要る（#1130）。取得対象は **🧭 未付与の Kind=EPIC で
 * 件数が未知のもの**だけに絞る（既に付いていれば再付与不要・leaf は無関係 — API 予算規約）。
 * @param {object[]} items
 * @returns {number[]}
 */
function selectSubIssueCountTargets(items) {
    return (items || [])
        .filter((it) => it && it.kind === 'EPIC' && !it.subIssues
            && !(it.labels || []).includes(TRACKING_LABEL))
        .map((it) => it.issue);
}

/**
 * sticky ステータスコメント本文を組み立てる（純粋関数）。
 * 連携 Issue の Project 状態（Status / AI Status / Size）と HITL（🙋 ラベル）を投影する。
 * @param {object} item { issue, status, aiStatus, hitlLabel, size }
 * @returns {string}
 */
function renderSticky(item) {
    const v = (x) => (x == null || x === '' ? '—' : String(x));
    const lines = [
        STICKY_MARKER,
        '## 🤖 autopilot status',
        '',
        '| field | value |',
        '| --- | --- |',
        `| Status | ${v(item.status)} |`,
        `| AI Status | ${v(item.aiStatus)} |`,
        `| HITL | ${item.hitlLabel ? 'Yes' : 'No'} |`,
        `| Size | ${v(item.size)} |`,
    ];
    // 人間が何待ちで止まっているかを 1 行で出す（#1315）。理由が変わらなければ本文も変わらない
    // ので、stickyUpsertPlan の冪等（同一本文は PATCH しない）はそのまま保たれる。
    const reason = HUMAN_WAIT_REASONS.find((r) => r.key === humanWaitReason(item));
    if (reason) lines.push('', `> いま: ${reason.icon} ${reason.label} — ${reason.detail}`);
    // DoD では daemon が headful 検証手順を別コメント（autopilot:dod-handoff マーカー）として
    // 生成する（sticky 本体は上書きしない）。sticky には 1 行ポインタだけ足す（#821）。
    // 画面を撮って渡した小さな PR（#6118）には、そのコメントが無い。item からは見分けられないので、両方の見方を書く。
    if (item && isShotWaiting(item)) lines.push('', '> 📷 AI が、前の画面とあとの画面を撮る番です。撮り終えると、人間の番になります。');
    else if (item && item.status === 'DoD') {
        lines.push(
            '',
            '> 🧪 **動作の確認** — 画面が変わる小さな PR は、モニターの作業机の［画面を見る］（崩れを直したものは［前と後を見る］）で見る。'
                + '人間が手で DoD にしたものは、このスレッドの `autopilot:dod-handoff` コメント（headful Playwright の検証手順）を参照。',
        );
    }
    // Awaiting Continuation（EPIC #906）: daemon が continuation ファイルの内容を別コメント
    // （autopilot-continuation マーカー）として提示する（sticky 本体は上書きしない）。
    // sticky には 1 行ポインタだけ足す（DoD と同形式）。
    if (item && item.aiStatus === AWAITING_CONTINUATION_STATUS) {
        lines.push(
            '',
            '> ⏸️ **チェックポイント継続待ち** — このスレッドの `autopilot-continuation` コメント'
                + '（残タスク・継続可否）を参照。`🙋 HITL` を外すと同フェーズへ再開します。',
        );
    }
    lines.push(
        '',
        `_Linked issue #${item.issue}. Maintained by autopilot (single writer); do not edit._`,
    );
    return lines.join('\n');
}

/** Project フィールド名 → listItems が返す item キーの対応（HITL はラベルなので含めない・#813） */
const FIELD_TO_ITEM_KEY = {
    Status: 'status',
    'AI Status': 'aiStatus',
    Size: 'size',
    Kind: 'kind',
};

/**
 * フィールド設定意図（applyResult / mergeProgressionIntents の戻り）を item のコピーに適用する。
 * 投影用に「フェーズ適用後の item 像」を I/O なしで得るための純粋関数（value=null はクリア）。
 * @param {object} item
 * @param {Array<{field: string, value: string|null}>} intents
 * @returns {object} 新しい item（元は破壊しない）
 */
function applyIntentsToItem(item, intents) {
    const out = { ...item };
    for (const { field, value } of intents || []) {
        const key = FIELD_TO_ITEM_KEY[field];
        if (key) out[key] = value;
    }
    return out;
}

// ---- Web モニタ俯瞰ボード: 表示対象の選別と enrichment の正規化（純粋） ----

/**
 * 俯瞰ボードに表示する item を選ぶ（純粋関数）。
 * 終端（Close/Done）と保留（Icebox）は除外する — 溜まり続けると表示も enrichment も
 * 重くなるため。操作は GitHub Projects で行う（ボードは読み取り専用）。
 * assignee を渡すと**自分が Assignees のいずれかである item**（{@link isAssignee}）に限定する
 * （未指定は従来どおり全件）。以前は daemon の dispatch 対象（enroll 判定 {@link ownsItem} =
 * 単一オーナーのみ）と厳密に一致させていたが、#938 でオーナーでない共同担当も自分の
 * monitor で観察できるよう**表示条件を広げた**（観察 = 状態閲覧のみで dispatch はしない。
 * board item の `owner` が実際に駆動する担当を示す）。
 * @param {object[]} items
 * @param {string|null} [assignee] daemon の --assignee（enroll モデル）
 * @returns {object[]}
 */
function selectBoardItems(items, assignee = null) {
    return (items || []).filter(
        (it) => it && !TERMINAL_STATUSES.has(it.status) && it.status !== 'Icebox'
            && isAssignee(it, assignee),
    );
}

/**
 * 俯瞰ボード enrichment（GraphQL ノード）を表示用に正規化する（純粋関数）。
 * @param {object} node issue(number:N){ state, subIssuesSummary, closedByPullRequestsReferences }
 * @returns {{issueState: string, subIssues: {total:number, completed:number, percent:number},
 *   prs: Array<{number:number, state:string, isDraft:boolean}>}}
 */
function normalizeBoardEnrichment(node) {
    const summary = (node && node.subIssuesSummary) || {};
    const nodes = (node && node.closedByPullRequestsReferences && node.closedByPullRequestsReferences.nodes) || [];
    return {
        issueState: (node && node.state) || null,
        // 合意の行があるか（#6029）。本文は EPIC の分だけ頼む。頼んでいなければ null
        agreed: node && typeof node.body === 'string' ? hasAgreementLine(node.body) : null,
        // AI が確かめ中・設計の相談の答え待ち などの印（#6030）。コメントは EPIC の分だけ頼む。ほかの人の文は、ここで捨てる
        turn: latestTurn((node && node.comments && node.comments.nodes) || [], isAutopilotBot),
        // 確認の画面の答えと、AI の返事（#6079）。判断は release-reply.js。Bot のものだけを残す
        releaseComments: ((node && node.comments && node.comments.nodes) || [])
            .filter((c) => c && isAutopilotBot(c.author) && String(c.body || '').startsWith('<!-- autopilot-release-'))
            .map((c) => ({ body: c.body, user: c.author, createdAt: c.createdAt })),
        // 親の EPIC（#2388。EPIC ごとにまとめるため。無ければ null）
        parent: node && node.parent && Number.isInteger(node.parent.number)
            ? { number: node.parent.number, title: node.parent.title || '' } : null,
        subIssues: {
            total: summary.total || 0,
            completed: summary.completed || 0,
            percent: summary.percentCompleted || 0,
        },
        prs: nodes.filter(Boolean).map(normalizeBoardPr),
    };
}

/** 板に載せる PR 1 つ（連携 PR と、topic → develop の PR・#6142） */
function normalizeBoardPr(n) {
    return {
        number: n.number,
        state: n.state,
        isDraft: Boolean(n.isDraft),
        // GitHub が判定するコンフリクト有無（MERGEABLE / CONFLICTING / UNKNOWN・#1348）。
        // 初回は非同期計算中の UNKNOWN になりうる（次の再取得で確定する）。
        mergeable: n.mergeable || null,
        // head / base のブランチ（#3179。EPIC の topic があるかを作業机の一文で見分ける・探す欄で PR のブランチを引く）
        branch: n.headRefName || null,
        base: n.baseRefName || null,
        // 先頭の commit（#6078。人間の確認のあいだに版が変わったかを、追加の読み取りなしで見る）
        ...(n.headRefOid ? { head: n.headRefOid } : {}),
    };
}

// ---- 俯瞰ボード再取得の GraphQL 予算節約（read GraphQL 一点集中の緩和） ----

/**
 * 俯瞰ボード表示を「アクティブに見られている」とみなす猶予（ms）。モニタは開いている間
 * `GET /board` を 5 秒ごとに叩くので、直近このTTL以内に board が読まれていれば観測中と判断する。
 */
const BOARD_WATCH_TTL_MS = 120_000;

/**
 * 誰もモニタを見ていないときでも、トラッカー sticky（sub-issue 進捗）が無限に古くならないよう
 * 最低限この間隔では refreshBoard を回す（アップキープ）。観測中は毎サイクル走るので影響なし。
 */
const BOARD_UPKEEP_MS = 1_800_000;

/**
 * tick が直前に取得した Project item スナップショット（`state.itemsCache`）を、後続の
 * refreshBoard が `gh project item-list`（~100 GraphQL pt）を撃ち直さず再利用してよいか
 * （純粋関数）。tick と refreshBoard は main loop で連続実行されるため、同一サイクル内では
 * 数秒差でしかなく再取得は完全な無駄になる（`.claude/rules/autopilot/github-api.md` 予算規約）。
 * @param {object} p
 * @param {number|string} p.now 現在時刻（ms epoch / ISO）
 * @param {?{items:object[], at:number|string}} p.cache tick が保存したスナップショット
 * @param {number} p.maxAgeMs これより新しければ再利用（既定は interval の半分）
 * @param {boolean} [p.forceFetch] モニタ「🔄 更新」など、明示的に最新を要求する場合は再取得
 * @returns {boolean} true=キャッシュ再利用可 / false=listItems を撃つ
 */
function shouldReuseItemsCache({ now, cache, maxAgeMs, forceFetch = false }) {
    if (forceFetch) return false;
    if (!cache || !Array.isArray(cache.items)) return false;
    if (!(maxAgeMs > 0)) return false;
    return toMs(now) - toMs(cache.at) < maxAgeMs;
}

/** Project の一覧を使い回す長さの既定（#2705）。tick・inject・delegate・ボードの取り直しが続けて来ても 1 回にする */
const ITEMS_MEMO_TTL_MS = 60_000;

/**
 * `project.listItems` の入口で、Project の一覧をどう手に入れるかを決める（純粋関数・#2705）。
 * 2026-12-01 の記録（#2697）では、一覧の取得が 1 回 100〜300 点で、tick・`POST /tick`・`/inject`・
 * ボードの取り直しが続けて同じ一覧を取り直し、トークンの 1 時間ぶんの大半を使っていた。
 * - `join`: いま取りに行っている最中なので、その結果を待って分け合う（`force` でも同じ。取り立てなので新しい）
 * - `reuse`: 直近に取った一覧が `maxAgeMs` より新しいので使い回す
 * - `fetch`: 取りに行く（覚えが無い・古い・`force`・`maxAgeMs` が 0 以下）
 * daemon が Project を書いたときは、呼び出し側が覚えを捨てるので、ここでは時刻だけを見る。
 * @param {object} p
 * @param {number|string} p.now
 * @param {?{at?:number|string, items?:object[], inflight?:object}} p.memo
 * @param {number} p.maxAgeMs
 * @param {boolean} [p.force] モニターの「更新」（`POST /refresh`）
 * @returns {'join'|'reuse'|'fetch'}
 */
function listItemsMemoAction({ now, memo, maxAgeMs, force = false }) {
    if (memo && memo.inflight) return 'join';
    if (force) return 'fetch';
    if (!memo || !Array.isArray(memo.items) || memo.at == null) return 'fetch';
    if (!(maxAgeMs > 0)) return 'fetch';
    return toMs(now) - toMs(memo.at) < maxAgeMs ? 'reuse' : 'fetch';
}

/** 閉じてからこの日数がたった終端の項目を Project でアーカイブする（#2706） */
const ARCHIVE_AFTER_DAYS = 7;
/** 1 回の tick でアーカイブするのは多くてもこの数（点を一度に使わない・#2706） */
const ARCHIVE_MAX_PER_TICK = 20;
/** 人間がアーカイブを戻した項目は、この日数は対象から外す（#2706） */
const ARCHIVE_RESTORE_SKIP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * アーカイブするまでの日数を env から読む（純粋関数・#2706）。数でない・負の値は既定に戻す。0 はアーカイブしない。
 * @param {string|undefined} raw `AUTOPILOT_ARCHIVE_AFTER_DAYS`
 * @returns {number}
 */
function archiveAfterDays(raw) {
    if (raw == null || String(raw).trim() === '') return ARCHIVE_AFTER_DAYS;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : ARCHIVE_AFTER_DAYS;
}

/**
 * 終わってから日がたった Project の項目を選ぶ（純粋関数・#2706）。一覧の取得（REST）は、アーカイブしていない
 * 項目を全部読むので、終わった項目が積もると 1 回の点数が増える（2026-12-01 は 576 項目のうち 545 が終わった項目）。
 * 選ぶのは、Status が Close / Done で、GitHub の Issue（または PR）が閉じていて（`contentState` が closed / merged）、
 * 閉じた時刻（`closedAt`）から `afterDays` 日以上たったもの。閉じた時刻が無い項目（gh の item-list で読んだとき）は選ばない。
 * 実行中の項目と、人間がアーカイブを戻した項目（`skipUntil` の期限の前）も選ばない。古く閉じたものから `max` 件まで。
 * @param {object[]} items Project の一覧（`normalizeProjectItem` の形）
 * @param {object} p
 * @param {number|string} p.now
 * @param {number} [p.afterDays] 0 以下はアーカイブしない
 * @param {number} [p.max]
 * @param {Set<number>} [p.running] 実行中の Issue
 * @param {Map<number, number>} [p.skipUntil] Issue → この時刻（ms）まで対象から外す
 * @returns {object[]} アーカイブする項目
 */
function selectArchivableItems(items, { now, afterDays = ARCHIVE_AFTER_DAYS, max = ARCHIVE_MAX_PER_TICK, running, skipUntil } = {}) {
    if (!(afterDays > 0) || !(max > 0)) return [];
    const nowMs = toMs(now);
    const limit = afterDays * DAY_MS;
    return (items || [])
        .filter((it) => it && TERMINAL_STATUSES.has(it.status) && it.itemId)
        .filter((it) => it.contentState === 'closed' || it.contentState === 'merged')
        .filter((it) => it.closedAt && Number.isFinite(toMs(it.closedAt)) && nowMs - toMs(it.closedAt) >= limit)
        .filter((it) => !(running && running.has(it.issue)))
        .filter((it) => !(skipUntil && skipUntil.has(it.issue) && toMs(skipUntil.get(it.issue)) > nowMs))
        .sort((a, b) => toMs(a.closedAt) - toMs(b.closedAt))
        .slice(0, max);
}

/**
 * アーカイブした項目が一覧に戻ってきたか（人間が Project の画面で戻した）を見て、覚えを直す（純粋関数・#2706）。
 * 戻した項目は `ARCHIVE_RESTORE_SKIP_DAYS` 日は対象から外す（すぐまたアーカイブしない）。期限の過ぎた外しは捨てる。
 * @param {object[]} items いまの一覧
 * @param {object} p
 * @param {number|string} p.now
 * @param {Map<number, number>} p.archived Issue → アーカイブした時刻（ms）
 * @param {Map<number, number>} p.skipUntil Issue → 外す期限（ms）
 * @returns {{archived: Map<number, number>, skipUntil: Map<number, number>, restored: number[]}}
 */
function archiveBookkeeping(items, { now, archived, skipUntil }) {
    const nowMs = toMs(now);
    const present = new Set((items || []).map((it) => it && it.issue));
    const nextArchived = new Map(archived || []);
    const nextSkip = new Map([...(skipUntil || [])].filter(([, until]) => toMs(until) > nowMs));
    const restored = [];
    for (const issue of nextArchived.keys()) {
        if (!present.has(issue)) continue;
        nextArchived.delete(issue);
        nextSkip.set(issue, nowMs + ARCHIVE_RESTORE_SKIP_DAYS * DAY_MS);
        restored.push(issue);
    }
    return { archived: nextArchived, skipUntil: nextSkip, restored };
}

/**
 * 一覧を使い回す長さを env から読む（純粋関数）。数でない・負の値は既定に戻す。0 は使い回さない。
 * @param {string|undefined} raw `AUTOPILOT_ITEMS_MEMO_MS`
 * @returns {number}
 */
function itemsMemoTtlMs(raw) {
    if (raw == null || String(raw).trim() === '') return ITEMS_MEMO_TTL_MS;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : ITEMS_MEMO_TTL_MS;
}

/**
 * 定期（main loop）の refreshBoard を実行すべきか（純粋関数）。俯瞰ボードは *表示専用* なので、
 * 誰も見ていない間は listItems / enrichment の read を撃たない。ただしトラッカー sticky が
 * 無限に古くならないよう、未観測でもアップキープ間隔を超えたら 1 度は走らせる。
 * POST /refresh・POST /tick 直後・起動時はこの判定を通さず常に実行する（呼び出し側で分岐）。
 * @param {object} p
 * @param {number|string} p.now 現在時刻
 * @param {?number|string} p.watchedAt 直近に `GET /board` が読まれた時刻（未観測なら null）
 * @param {?number|string} p.lastBoardAt 直近に board を実構築した時刻（`state.board.updatedAt`）
 * @param {number} p.watchTtlMs これ以内に観測されていれば「観測中」
 * @param {number} p.upkeepMs 未観測時にトラッカー維持のため走らせる最低間隔
 * @returns {boolean}
 */
function shouldRefreshBoardPeriodic({ now, watchedAt, lastBoardAt, watchTtlMs, upkeepMs }) {
    const n = toMs(now);
    if (watchedAt != null && n - toMs(watchedAt) <= watchTtlMs) return true;
    if (lastBoardAt == null) return true;
    return n - toMs(lastBoardAt) >= upkeepMs;
}

// ---- トラッカー sticky (#934): 分解済み EPIC に sub-issue 進捗 + Close 指示を出す ----

/**
 * 分解済み EPIC（トラッカー）Issue 用 sticky コメントの識別マーカー。
 * 連携 PR 側の Status 投影（{@link STICKY_MARKER}）とは別の面 — EPIC 本体には
 * Status/AI Status ではなく sub-issue 進捗と人間アクション（Close 指示）を出す。
 */
const TRACKER_STICKY_MARKER = '<!-- autopilot-tracker-status -->';

/**
 * トラッカー Issue に sub-issue 進捗 sticky を出すべきか（純粋関数）。
 * トラッカー && 非終端 && sub-issue が 1 件以上（total>0）のときだけ true。
 * 俯瞰ボードの enrichment（{@link normalizeBoardEnrichment} / board キャッシュ）がそのまま
 * 使える形（tracker: boolean, status, subIssues: {total}）を想定する — 追加の GraphQL を
 * 発生させないため（`.claude/rules/autopilot/github-api.md` 予算規約）。
 * @param {object} item { tracker, status, subIssues: {total} }
 * @returns {boolean}
 */
function needsTrackerSticky(item) {
    if (!item || !item.tracker) return false;
    if (TERMINAL_STATUSES.has(item.status)) return false;
    // 分解の前に付いた子だけの EPIC に「分解済み」「全部済んだ」と書かない（#5553）
    if (epicUnsplit(item)) return false;
    return Boolean(item.subIssues && item.subIssues.total > 0);
}

/**
 * 分解済み EPIC の sub-issue 進捗 + 人間アクション sticky 本文を組み立てる（純粋関数）。
 * 全 sub-issue 完了時（completed===total>0）は Close を促す文言に切り替える。
 * @param {object} item { issue, subIssues: {total, completed, percent} }
 * @returns {string}
 */
function renderTrackerSticky(item) {
    const { total = 0, completed = 0, percent = 0 } = (item && item.subIssues) || {};
    const allDone = total > 0 && completed === total;
    const lines = [TRACKER_STICKY_MARKER, ''];
    if (allDone) {
        lines.push(
            `✅ **全 sub-issue が完了しました（${completed}/${total}）** — **リリース確認に進みます**`,
            'autopilot がプレビューで確かめる観点をこの Issue にまとめます（#2430。🙋 が付いているときは、モニターの'
                + '「確認の結果を書く」から AI に頼んでください）。確かめて OK なら、'
                + 'topic → develop の PR をマージして**この EPIC を Close してください**'
                + '（closed-reconcile が Project を Close に整合します）。autopilot は develop へマージせず、EPIC も自動 Close しません。',
        );
    } else {
        lines.push(
            `🧭 **分解済み EPIC** — sub-issue: 完了 **${completed}/${total} (${percent}%)**`,
            'サブ Issue の実装を待っています。**すべて閉じたらこの EPIC を Close**'
                + '（または Project の Status を Close/Done に変更）してください。'
                + ' autopilot は設計上 EPIC を自動 Close しません。',
        );
    }
    lines.push('', `_Linked issue #${item.issue}. Maintained by autopilot (single writer); do not edit._`);
    return lines.join('\n');
}

// ---- DoD handoff (#821): headful 検証をホスト Claude へ渡す引き継ぎ生成 ----

/**
 * DoD 引き継ぎコメントの識別マーカーを組む（冪等性の判定に使う）。手動実演（PR #818）と同形式。
 * @param {number} issue
 * @param {number} pr
 * @returns {string}
 */
function dodHandoffMarker(issue, pr) {
    return `<!-- autopilot:dod-handoff issue=${issue} pr=${pr} -->`;
}

/**
 * コメント本文が DoD 引き継ぎコメントか判定する（純粋関数）。issue/pr 番号には依存しない
 * （マーカーの接頭辞のみで判定するので、再投稿の冪等チェックに使える）。
 * @param {string} body
 * @returns {boolean}
 */
function isDodHandoffComment(body) {
    if (!body) return false;
    return body.includes('<!-- autopilot:dod-handoff');
}

/**
 * コメント一覧に DoD 引き継ぎコメントが既にあるか（純粋関数・冪等性の判定）。
 * @param {Array<{body: string}>} comments
 * @returns {boolean}
 */
function hasDodHandoffComment(comments) {
    return (comments || []).some((c) => c && isDodHandoffComment(c.body));
}

/**
 * CI のブランチプレビュー URL のパターン（優先順）。
 * `https://preview.smalruby.app/<slug>/` — stg の API を見るプレビュー（#1344）。
 * 旧 GitHub Pages のプレビュー（`https://smalruby.jp/smalruby3-editor/<branch>/`・prod の API）は
 * #1345 で出力を止めた。古い PR のコメントに残っていても更新されないので拾わない。
 */
const PREVIEW_URL_RES = [
    /https:\/\/preview\.smalruby\.app\/[^\s)<>"'`]+/,
];

/**
 * PR のコメント群から CI が貼ったブランチプレビュー URL を拾う（純粋関数）。
 * パターンの優先順に探し、同じパターンでは先に現れたものを採用する。見つからなければ null。
 * @param {Array<{body: string}>} comments
 * @returns {string|null}
 */
function extractPreviewUrl(comments) {
    for (const re of PREVIEW_URL_RES) {
        for (const c of comments || []) {
            const m = c && c.body && c.body.match(re);
            if (m) return m[0];
        }
    }
    return null;
}

/**
 * Issue 本文から DoD チェックリストのブロックを抜き出す（純粋関数）。
 * `## DoD`（または `Definition of Done`）見出しの次行から次の見出しまでを返す。
 * 見つからなければ null（呼び出し側がフォールバック文言を入れる）。
 * @param {string} body Issue 本文（Markdown）
 * @returns {string|null}
 */
function extractDodChecklist(body) {
    if (!body) return null;
    const lines = body.split(/\r?\n/);
    let start = -1;
    for (let i = 0; i < lines.length; i++) {
        if (/^#{1,6}\s+(DoD|Definition of Done)\b/i.test(lines[i].trim())) {
            start = i + 1;
            break;
        }
    }
    if (start === -1) return null;
    const block = [];
    for (let i = start; i < lines.length; i++) {
        if (/^#{1,6}\s/.test(lines[i].trim())) break; // 次の見出しで打ち切り
        block.push(lines[i]);
    }
    const text = block.join('\n').trim();
    return text || null;
}

/**
 * DoD 引き継ぎが必要か判定する（純粋関数）。DoD + 連携 PR あり + 未生成（引き継ぎコメント無し）
 * で true。EPIC は実装 PR を持たないので対象外。生成済みなら false（冪等・二重投稿防止）。
 * @param {object} item { status, kind }
 * @param {object} ctx { hasHandoffComment: boolean, hasPr: boolean }
 * @returns {boolean}
 */
function needsDodHandoff(item, ctx = {}) {
    if (!item || isTrackerItem(item) || isTaskItem(item)) return false;
    if (item.status !== 'DoD' || isShotWaiting(item)) return false;
    if (!ctx.hasPr) return false;
    return !ctx.hasHandoffComment;
}

/**
 * DoD 引き継ぎコメントの本文をテンプレート生成する（純粋関数・LLM 不使用）。
 * コンテナ内 daemon は headless なので、ホスト側 Claude（headful Playwright）に渡す
 * 検証手順をそのまま投稿できる文面にする。具体手順は host Claude が Issue/PR を読んで補完する前提
 * の雛形（プレビュー URL ＋ Issue の DoD チェックリスト転記 ＋ 定型 headful 手順 ＋ 報告の出口）。
 * @param {object} p
 * @param {number} p.issue 連携 Issue 番号
 * @param {number} p.pr PR 番号
 * @param {string} [p.repo] `owner/name`（PR リンク用。省略時は番号のみ）
 * @param {string} [p.branch] PR のブランチ名（省略可）
 * @param {string|null} [p.previewUrl] CI のブランチプレビュー URL（無ければフォールバック文言）
 * @param {string|null} [p.dodChecklist] Issue の DoD チェックリスト（無ければフォールバック文言）
 * @returns {string}
 */
function dodHandoffBody({ issue, pr, repo, branch, previewUrl, dodChecklist }) {
    const prRef = repo ? `${repo} #${pr}` : `#${pr}`;
    const branchLine = branch ? ` / ブランチ \`${branch}\`` : '';
    const preview = previewUrl
        ? `\`${previewUrl}\``
        : '_（プレビュー URL を CI コメントから取得できませんでした。CI のビルド完了を待つか、'
            + 'ローカル dev server で確認してください。）_';
    const checklist = dodChecklist && dodChecklist.trim()
        ? escapeMarkers(dodChecklist.trim())
        : '_（Issue 本文に DoD チェックリストが見つかりませんでした。Issue と PR 本文を読んで'
            + '検証項目を補完してください。）_';
    return [
        dodHandoffMarker(issue, pr),
        '## 🧪 DoD 引き継ぎ（headful Playwright / ホスト Claude 用）',
        '',
        'このコメントは **DoD フェーズの引き継ぎドキュメント**です。コンテナ内 autopilot は headless の',
        'ため実ブラウザ確認ができません。**ホスト側のあなたの Claude（headful Playwright MCP）**で以下を',
        '実施し、結果をこの PR にコメントしてください。',
        '',
        '`---` 以下をそのままホストの Claude に貼り付けてください。',
        '',
        '---',
        '',
        `**役割**: PR ${prRef}（Issue #${issue}）の **DoD を headful Playwright MCP（ホストの実 Chrome）で`,
        '検証**してください。autopilot はコンテナ内で headless のためあなたに引き継ぎます。',
        '',
        '### 対象',
        '',
        `- PR: ${prRef}${branchLine}`,
        `- プレビュー（CI ビルド済み・dev server 不要）: ${preview}`,
        '- 変更点の要約は PR 本文を参照。**検証前に PR の CI が green であることを確認すること**',
        '  （daemon は CI 状態をチェックせずこの引き継ぎを生成している）。',
        '',
        '### 事前準備',
        '',
        '- ホストの Chrome を Playwright MCP で headful 操作する（`reference_host_playwright_mcp.md` の構成）。',
        '- URL には常に `?no_beforeunload=1` を付ける。',
        '- **秘密情報（バイパストークン等）は本文・ログに残さないこと**。必要ならローカル `.env` の値を',
        '  読み、URL パラメータに使うだけにする（値はコメントに書かない）。',
        '',
        '### 検証手順（Issue の DoD チェックリスト）',
        '',
        `以下は Issue #${issue} の DoD をそのまま転記したもの。各項目を headful で確認し、結果を記録する。`,
        'スクショは `tmp/` に保存し、UI に視覚的変更があれば `docs/<feature>/screenshots/` に既存の命名規則',
        '（`docs/_screenshot-guidelines.md`）で追加してブランチに追加コミット（あなたの手元で commit/push）する。',
        '',
        checklist,
        '',
        '### 報告（完了の出口）',
        '',
        `- **すべて OK**: この PR ${prRef} に「DoD 検証 OK」+ スクショ要約をコメント。スクショ commit を push。`,
        '  → 人間が merge して Close（既存 merge-progression が leaf を Close）。',
        '- **NG / 要修正**: NG 項目を **Request changes** で PR に出し、`🙋 HITL` ラベルを外す → autopilot が',
        '  **DoD を解除して address-review** を起動し、その Request changes で指定した分に対応します（Review と対称）。',
        '- **判断に迷う**: 論点を PR にコメントして人間に確認。',
        '',
        '検証は **本番 Chrome** で行うこと（Playwright の Chromium はポリシーが緩く誤検知することがある）。',
    ].join('\n');
}

// ---- 協調的チェックポイント（EPIC #906）: checkpoint 結果スキーマ・continuation パーサ・
// 反復上限。worker（実装コンポーネント B・#911）と daemon（実装コンポーネント D・#912）が
// 依存する純粋ロジックをここで先に確定する（本 Issue はこの基盤 leaf）。 ----

/**
 * 結果ペイロードが checkpoint（協調的チェックポイント）を表すか（純粋関数）。
 *
 * checkpoint には専用の `signal` 値を設けない。既存の `signal:'hitl'`
 * （契約 `docs/autopilot/autonomous-contract.md` §2.3）に
 * `nextAiStatus:'Awaiting Continuation'` を乗せた特別な形として表現する
 * （`contract.js` の SIGNALS/TOKENS/validateResult は変更不要。「常に HITL」という設計も
 * 既存の hitl 分岐がそのまま満たす）。
 * @param {object} result 結果ペイロード（AUTOPILOT_RESULT_FILE の内容）
 * @returns {boolean}
 */
function isCheckpointResult(result) {
    return Boolean(result) && result.signal === 'hitl' && result.nextAiStatus === AWAITING_CONTINUATION_STATUS;
}

/**
 * checkpoint 時に worker が書く残タスクファイルのパス規約（EPIC #906 で確定）。
 * worktree/repo 相対パス。worker が commit し、daemon/次の worker 実行が読む。
 * @param {number|string} issue
 * @returns {string}
 */
function continuationFilePath(issue) {
    return `tmp/autopilot-continuation-${issue}.md`;
}

/**
 * continuation ファイル冒頭に置くマーカー行を組む（`dodHandoffMarker` と対の規約）。
 *
 * Project の AI Status は単一の `Awaiting Continuation` に潰れて元フェーズ名を保持できない。
 * そこで元フェーズ名（再開時にどのフェーズへ dispatch するか）と反復回数を、commit されて
 * 永続する continuation ファイルのマーカーに記録する。
 * @param {number|string} issue
 * @param {string} phase 元フェーズ名（例 'implement'）
 * @param {number} iteration 連続 checkpoint 回数（1 始まり）
 * @returns {string}
 */
function continuationMarker(issue, phase, iteration) {
    return `<!-- autopilot-continuation issue=${issue} phase=${phase} iteration=${iteration} -->`;
}

/**
 * continuation ファイルのマーカー行を解析する（純粋関数）。マッチしなければ null。
 * @param {string} text マーカーを含む行（またはファイル全文）
 * @returns {{issue: number, phase: string, iteration: number}|null}
 */
function parseContinuationMarker(text) {
    if (!text) return null;
    const m = String(text).match(
        /<!--\s*autopilot-continuation\s+issue=(\d+)\s+phase=([\w-]+)\s+iteration=(\d+)\s*-->/,
    );
    if (!m) return null;
    return { issue: Number(m[1]), phase: m[2], iteration: Number(m[3]) };
}

/**
 * continuation ファイルの Markdown 見出しから箇条書きの各行を抜き出す内部ヘルパー。
 * @param {string} content ファイル全文
 * @param {string} heading 見出しテキスト（正規表現の特殊文字を含まない前提）
 * @returns {string} 見出し直下〜次の見出しまでのブロック本文（トリム済み、無ければ空文字）
 */
function extractContinuationSection(content, heading) {
    const lines = (content || '').split(/\r?\n/);
    const headingRe = new RegExp(`^#{1,6}\\s+${heading}\\s*$`);
    let start = -1;
    for (let i = 0; i < lines.length; i++) {
        if (headingRe.test(lines[i].trim())) {
            start = i + 1;
            break;
        }
    }
    if (start === -1) return '';
    const block = [];
    for (let i = start; i < lines.length; i++) {
        if (/^#{1,6}\s/.test(lines[i].trim())) break; // 次の見出しで打ち切り
        block.push(lines[i]);
    }
    return block.join('\n').trim();
}

/**
 * 箇条書きブロック（`- foo` / `* foo` の行の並び）を文字列配列に変換する内部ヘルパー。
 * @param {string} block
 * @returns {string[]}
 */
function continuationBullets(block) {
    return (block || '')
        .split(/\r?\n/)
        .map((l) => l.replace(/^[-*]\s*/, '').trim())
        .filter(Boolean);
}

/**
 * continuation ファイル本文を解析する（純粋関数）。EPIC #906 の checkpoint 手順（worker
 * プロンプト・実装コンポーネント B・#911 で規定）が書く固定フォーマットを想定:
 *
 * ```
 * <!-- autopilot-continuation issue=123 phase=implement iteration=1 -->
 * ## 完了済み
 * - foo
 *
 * ## 残タスク
 * - bar
 *
 * ## 次の一手
 * 自由記述
 *
 * ## 継続して安全か
 * はい: 理由...
 * ```
 *
 * 見出しが欠けている項目は空配列/null で返す（壊れたファイルでも daemon が落ちないように
 * フォールバックする。安全側 = safeToContinue が読めなければ null＝不明として扱う）。
 * @param {string} content ファイル全文
 * @returns {{issue: number|null, phase: string|null, iteration: number|null,
 *   completed: string[], remaining: string[], nextStep: string|null,
 *   safeToContinue: boolean|null, reason: string|null}}
 */
function parseContinuationFile(content) {
    const text = content || '';
    const marker = parseContinuationMarker(text);
    const safeBlock = extractContinuationSection(text, '継続して安全か');
    let safeToContinue = null;
    let reason = null;
    if (safeBlock) {
        const m = safeBlock.match(/^(はい|いいえ|yes|no)\s*[:：]?\s*([\s\S]*)$/i);
        if (m) {
            safeToContinue = /^(はい|yes)/i.test(m[1]);
            reason = m[2] && m[2].trim() ? m[2].trim() : null;
        }
    }
    const nextStep = extractContinuationSection(text, '次の一手') || null;
    return {
        issue: marker ? marker.issue : null,
        phase: marker ? marker.phase : null,
        iteration: marker ? marker.iteration : null,
        completed: continuationBullets(extractContinuationSection(text, '完了済み')),
        remaining: continuationBullets(extractContinuationSection(text, '残タスク')),
        nextStep,
        safeToContinue,
        reason,
    };
}

/** 連続 checkpoint の反復上限の既定値（EPIC #906 で確定: 3 回）。 */
const DEFAULT_MAX_CHECKPOINT_ITERATIONS = 3;

/**
 * 連続 checkpoint 回数から次アクションを決める（純粋関数・無限ループ防止）。
 * 上限を超えたら `escalate`（daemon が Blocked にして人間へエスカレーション）、
 * それ以外は `continue`（同フェーズへ再 dispatch）。
 * @param {number} iteration 今回の checkpoint が何回目か（1 始まり。
 *   {@link parseContinuationFile} が返す `iteration` を渡す想定）
 * @param {number} [maxIterations] 上限（既定 {@link DEFAULT_MAX_CHECKPOINT_ITERATIONS}）
 * @returns {{action: 'continue'|'escalate', reason: string}}
 */
function checkpointIterationDecision(iteration, maxIterations = DEFAULT_MAX_CHECKPOINT_ITERATIONS) {
    const n = Number.isFinite(iteration) ? iteration : 0;
    if (n > maxIterations) {
        return { action: 'escalate', reason: `checkpoint iteration ${n} exceeds limit ${maxIterations}` };
    }
    return { action: 'continue', reason: `checkpoint iteration ${n} within limit ${maxIterations}` };
}

/**
 * 連続 checkpoint が反復上限を超えたとき、どの形で人間へ渡すかを決める（純粋関数・#4451）。
 * ふつうの item は Blocked + 🙋（🙋 を外すと address-review / triage）。🧭 トラッカーは
 * `phaseForItem` が Blocked で null を返し、🙋 を外しても出口が無いので Blocked にしない。
 * 代わりに AI Status を Awaiting Continuation のまま 🙋 を付ける（#22b。🙋 を外すと release-check が続きから再開する）。
 * @param {object} item { status, aiStatus, labels }
 * @returns {'tracker-hitl'|'blocked'}
 */
function checkpointEscalationAction(item) {
    if (hasTrackingLabel(item) && item.status === 'In Progress') return 'tracker-hitl';
    return 'blocked';
}

/**
 * 1 回の run の絶対上限（watchdog `tMaxMs`）の既定値: 60 分。
 * 当初の 30 分では大きな実装が 1 回に収まらず、checkpoint を繰り返して上限（3 回）で
 * Blocked に近づいた（#1258）。settings.json の `watchdog.maxMinutes` で変えられる。
 */
const DEFAULT_RUN_MAX_MS = 60 * 60 * 1000;
/** soft-limit から絶対上限までの、worker がまとめに使う時間（EPIC #906 の「残り約8分」を維持）。 */
const CHECKPOINT_WRAP_UP_MS = 8 * 60 * 1000;
/** soft-limit（worker に「まとめに入れ」信号を送るまでの時間）の既定値: 52 分（= 60 分 − 8 分）。 */
const DEFAULT_CHECKPOINT_SOFT_LIMIT_MS = DEFAULT_RUN_MAX_MS - CHECKPOINT_WRAP_UP_MS;
/**
 * run が無くなってから Blocked にするまでの猶予（stuck 検知）は、絶対上限にこれを足した値。
 * 生きている run を誤って止めないよう、常に上限より長くする（#816）。
 */
const STUCK_MARGIN_MS = 5 * 60 * 1000;

/**
 * settings の `watchdog`（分単位）から runner の時間設定を作る（純粋関数）。
 * - `maxMinutes`: 1 回の run の絶対上限（超えたら kill）
 * - `softMinutes`: checkpoint 信号を送る時刻。省略時は `maxMinutes` − 8 分
 * 不正な値（数でない・0 以下・soft が max 以上）は既定に戻す（無人運用で daemon を落とさない）。
 * @param {object} [watchdog] settings.watchdog
 * @returns {{tMaxMs: number, tSoftMs: number, stuckMs: number}}
 */
function watchdogFromSettings(watchdog) {
    const toMs = (min) => (typeof min === 'number' && Number.isFinite(min) && min > 0 ? Math.round(min * 60 * 1000) : null);
    const w = watchdog || {};
    const tMaxMs = toMs(w.maxMinutes) || DEFAULT_RUN_MAX_MS;
    let tSoftMs = toMs(w.softMinutes);
    if (tSoftMs === null || tSoftMs >= tMaxMs) tSoftMs = Math.max(tMaxMs - CHECKPOINT_WRAP_UP_MS, Math.round(tMaxMs / 2));
    return { tMaxMs, tSoftMs, stuckMs: tMaxMs + STUCK_MARGIN_MS };
}

/**
 * worker へ送る checkpoint 信号の文言（純粋関数）。残り時間は設定から計算する。
 * @param {object} [cfg] { tMaxMs, tSoftMs }
 * @returns {string}
 */
function checkpointSignalMessage(cfg = {}) {
    const tMaxMs = cfg.tMaxMs ?? DEFAULT_RUN_MAX_MS;
    const tSoftMs = cfg.tSoftMs ?? DEFAULT_CHECKPOINT_SOFT_LIMIT_MS;
    const minutes = Math.max(1, Math.round((tMaxMs - tSoftMs) / 60000));
    return `⏰ 残り約${minutes}分。新しい大きな作業を始めず、安全な区切りで停止して checkpoint 手順を実行して`;
}

/**
 * soft-limit を超えたら worker に checkpoint 信号（「まとめに入れ」の tmux send-keys）を送る
 * べきかを判定する（純粋関数・実装コンポーネント A・#911 で runner が使用）。
 *
 * 既存の {@link evaluate}（watchdog の action 決定）とは**独立した関数**にする —
 * `evaluate` の戻り値に新しい action を追加すると、`runner.js` の既存呼び出しが未知の
 * action を受け取って誤動作しうる（#911 が runner.js を更新するまでの間、develop 上の
 * 既存フェーズの watchdog ループを壊すリスクがある）。この関数は `evaluate` と並行して
 * 呼び、送るべきなら呼び出し側が 1 回だけ tmux send-keys してから `state.softSignalSent`
 * を true にする（多重送信防止は呼び出し側の責務）。
 * @param {object} state { elapsedMs, ready, dead, resultPresent, softSignalSent }
 * @param {object} [cfg] { tSoftMs }（既定 {@link DEFAULT_CHECKPOINT_SOFT_LIMIT_MS}）
 * @returns {boolean}
 */
function shouldSignalCheckpoint(state, cfg = {}) {
    if (!state || state.softSignalSent || state.resultPresent || state.dead || !state.ready) return false;
    const tSoftMs = cfg.tSoftMs ?? DEFAULT_CHECKPOINT_SOFT_LIMIT_MS;
    return state.elapsedMs > tSoftMs;
}

/**
 * 既定の設定（{@link DEFAULT_RUN_MAX_MS} / {@link DEFAULT_CHECKPOINT_SOFT_LIMIT_MS}）での
 * checkpoint 信号の文言（実装コンポーネント A・#911）。設定を変えたときは runner が
 * {@link checkpointSignalMessage} で残り時間を計算し直す。worker は
 * `docs/autopilot/autonomous-contract.md` の協調的チェックポイント手順に従う。
 */
const CHECKPOINT_SIGNAL_MESSAGE = checkpointSignalMessage();

/**
 * checkpoint 継続コメント（daemon が Issue へ upsert する・実装コンポーネント D・#912）の
 * 識別マーカー。{@link continuationMarker}（continuation ファイル冒頭の marker）とは別物
 * （こちらはコメントの冪等 upsert 用の固定文字列で issue/phase/iteration を含まない）。
 */
const CHECKPOINT_CONTINUATION_COMMENT_MARKER = '<!-- autopilot-continuation-comment -->';

/**
 * {@link parseContinuationFile} の結果から、Issue へ提示する checkpoint 継続コメントの本文を
 * 組み立てる（純粋関数・実装コンポーネント D・#912）。daemon が checkpoint 結果を受けたときに
 * `upsertMarkedComment` で 1 コメントへ upsert する（{@link renderSticky} が出す
 * 「`autopilot-continuation` コメントを参照」という 1 行ポインタの実体）。コメントは対象
 * Issue のスレッド内に投稿されるため issue 番号自体は本文に埋め込む必要が無い。
 * @param {{phase: string|null, iteration: number|null, completed: string[], remaining: string[],
 *   nextStep: string|null, safeToContinue: boolean|null, reason: string|null}} parsed
 *   {@link parseContinuationFile} の戻り値
 * @returns {string}
 */
function continuationCommentBody(parsed) {
    const p = parsed || {};
    const phase = p.phase || 'implement';
    const iteration = p.iteration || 1;
    const bullets = (arr) => (Array.isArray(arr) && arr.length ? arr.map((l) => `- ${l}`).join('\n') : '_(なし)_');
    const safeLabel = p.safeToContinue === false ? 'いいえ' : 'はい';
    const safe = p.reason ? `${safeLabel}: ${p.reason}` : safeLabel;
    return [
        CHECKPOINT_CONTINUATION_COMMENT_MARKER,
        ...[
            `## ⏸️ チェックポイント継続待ち（${iteration} 回目・フェーズ \`${phase}\`）`,
            '',
            `soft-limit のため \`${phase}\` フェーズを安全な区切りで中断しました（EPIC #906）。`,
            '',
            '### 完了済み',
            bullets(p.completed),
            '',
            '### 残タスク',
            bullets(p.remaining),
            '',
            '### 次の一手',
            p.nextStep || '_(記載なし)_',
            '',
            '### 継続して安全か',
            safe,
            '',
            `\`🙋 HITL\` を外すと \`${phase}\` フェーズへ再開します。`,
        ].map(escapeMarkers),
    ].join('\n');
}

/**
 * レビュー指摘の 3 分類（#921）。`autopilot-review.md` が各指摘コメントの先頭に
 * `**[Must]**` 等のマーカーを付け、`autopilot-address-review.md` が分類に応じて
 * 対応方針（{@link REVIEW_FINDING_POLICY}）を切り替える。
 * - Must: セキュリティ問題・考慮漏れ（明確なバグ/退行）。必ず直す。
 * - Question: 直した方がいいが動作する／稀なコーナーケース。人間との対話が要りうる。
 * - FYI: 気になるが直すほどではない。
 */
const REVIEW_FINDING_CATEGORIES = ['Must', 'Question', 'FYI'];

/** PR コメント本文中の分類マーカー（例: `**[Must]**`）を検出する正規表現 */
const REVIEW_FINDING_MARKER_RE = /\*\*\[(Must|Question|FYI)\]\*\*/;

/**
 * コメント本文から分類マーカーを抜き出す（純粋関数）。
 * bot のまとめコメント・sticky・人間のコメントなど、マーカーの無いものは null。
 * @param {string} body
 * @returns {'Must'|'Question'|'FYI'|null}
 */
function parseReviewFindingCategory(body) {
    if (!body) return null;
    const m = body.match(REVIEW_FINDING_MARKER_RE);
    return m ? m[1] : null;
}

/**
 * 複数コメントから分類ごとの件数を集計する（純粋関数）。マーカーの無いコメントは無視。
 * まとめコメント（#1248）は 1 コメント内の複数指摘を ID で重複除去して数え、旧形式
 * （1 コメント 1 マーカー）は 1 コメント 1 件として合算する（既存 PR の後方互換）。
 * `#893` で失われた「敵対的レビューの深さの視認性」をサマリとして復元するために使う。
 * @param {Array<{body: string}>} comments
 * @returns {{Must: number, Question: number, FYI: number}}
 */
function countReviewFindings(comments) {
    const counts = { Must: 0, Question: 0, FYI: 0 };
    const seen = new Set();
    for (const c of comments || []) {
        if (!isAutopilotMarkerComment(c)) continue;
        for (const f of parseReviewFindings(c.body)) {
            if (f.id) {
                if (seen.has(f.id)) continue;
                seen.add(f.id);
            }
            counts[f.category] += 1;
        }
    }
    return counts;
}

/**
 * 分類集計から人間向けの 1 行サマリを作る（純粋関数）。指摘が無ければ「指摘なし」。
 * review フェーズの完了コメント / sticky に残す想定（`renderSticky` とは独立に呼ばれる）。
 * @param {{Must: number, Question: number, FYI: number}} counts
 * @returns {string}
 */
function renderReviewFindingsSummary(counts) {
    const c = { Must: 0, Question: 0, FYI: 0, ...counts };
    const total = c.Must + c.Question + c.FYI;
    if (total === 0) return '指摘なし。';
    return `指摘 ${total} 件（Must ${c.Must} / Question ${c.Question} / FYI ${c.FYI}）`;
}

/**
 * 分類ごとの autopilot 対応方針（#921 の DoD。review/address-review 両プロンプトが従う
 * 唯一の真実）。指摘を「載せるだけ」で終わらせず、敵対的レビューの結果を積極的に直す方針。
 * - Must: 必ず修正する（'fix'）
 * - Question: 基本は修正する。よほど大変・効果が小さいときだけ見送り、その場合も follow-up の
 *   sub-issue を作って番号をまとめコメントに残す。仕様・方針の選択が要るものだけ人間へ HITL
 *   （'fix-or-followup'）
 * - FYI: 簡単に直せるものは修正する。ただし振る舞いが変わる・設定値（env / settings /
 *   URL パラメータ等）が増える・infra（`infra/**`）の変更が要るものは見送り、理由を残す
 *   （'fix-if-easy'）
 */
const REVIEW_FINDING_POLICY = {
    Must: 'fix',
    Question: 'fix-or-followup',
    FYI: 'fix-if-easy',
};

/**
 * 分類から対応方針を返す（純粋関数）。未知の分類（マーカー無し等）は安全側で 'ignore'。
 * @param {string} category
 * @returns {'fix'|'fix-or-followup'|'fix-if-easy'|'ignore'}
 */
function addressReviewPolicyFor(category) {
    return REVIEW_FINDING_POLICY[category] || 'ignore';
}

/**
 * レビュー指摘のまとめコメント（#1248）。1 回のレビューの全指摘を 1 コメントに集約し、
 * 冒頭のマーカーで round（同じ PR の何回目のレビューか）を識別する。冪等判定
 * （{@link findReviewFindingsComment}）と連番の継続（{@link nextReviewFindingNumbers}）に使う。
 */
const REVIEW_FINDINGS_MARKER_PREFIX = '<!-- autopilot-review-findings';
const REVIEW_FINDINGS_ROUND_RE = /<!--\s*autopilot-review-findings\s+round=(\d+)\s*-->/;

/** 分類 ↔ ID 接頭辞（`M1` / `Q1` / `FYI1`）。並び順はまとめコメントの見出し順を兼ねる */
const REVIEW_FINDING_ID_PREFIX = { Must: 'M', Question: 'Q', FYI: 'FYI' };

/** まとめコメント内の ID 付き指摘（例: `**[Q1]**`）を検出する正規表現 */
const REVIEW_FINDING_ID_MARKER_RE = /\*\*\[(M|Q|FYI)(\d+)\]\*\*/g;

/**
 * 人間の返信中の ID 参照。表記ゆれ（`Question1` / `Must1` / `F1`）を受け、前後が英数字の
 * ものは ID とみなさない（`HTTP2` / `AM1` / `MQ1x` に誤マッチしない）。全角は NFKC 済み前提。
 */
const REVIEW_FINDING_REF_RE = /(?<![A-Za-z0-9])(must|question|fyi|m|q|f)(\d+)(?![A-Za-z0-9])/gi;

const REF_ALIAS_TO_CATEGORY = {
    must: 'Must', m: 'Must', question: 'Question', q: 'Question', fyi: 'FYI', f: 'FYI',
};

/**
 * round からまとめコメントのマーカーを作る（純粋関数）。
 * @param {number} round
 * @returns {string}
 */
function reviewFindingsMarker(round) {
    return `${REVIEW_FINDINGS_MARKER_PREFIX} round=${round} -->`;
}

/**
 * コメント本文からまとめコメントの round を読む（純粋関数）。まとめコメントでなければ null。
 * @param {string} body
 * @returns {number|null}
 */
function parseReviewFindingsRound(body) {
    if (!body) return null;
    const m = body.match(REVIEW_FINDINGS_ROUND_RE);
    return m ? Number(m[1]) : null;
}

/**
 * 次のレビューの round（既存まとめコメントの最大 round + 1。無ければ 1）を返す（純粋関数）。
 * @param {Array<{body: string}>} comments
 * @returns {number}
 */
function nextReviewFindingsRound(comments) {
    let max = 0;
    for (const c of comments || []) {
        if (!isAutopilotMarkerComment(c)) continue;
        const round = parseReviewFindingsRound(c.body);
        if (round && round > max) max = round;
    }
    return max + 1;
}

/**
 * 指定 round のまとめコメントを返す（純粋関数）。再実行時に二重投稿せず編集するための判定。
 * @param {Array<{body: string}>} comments
 * @param {number} round
 * @returns {object|null}
 */
function findReviewFindingsComment(comments, round) {
    return (comments || []).find(c => isAutopilotMarkerComment(c) && parseReviewFindingsRound(c.body) === round) || null;
}

/**
 * モニターの「AI に直してもらう」で見せる bot の指摘（純粋関数・#2415）。いちばん新しい round の
 * まとめコメントの本文と件数。件数は全 round を合わせたもの（{@link countReviewFindings}）ではなく、
 * 見せる round のものにする（見ている本文と数がずれないように）。まとめコメントが無ければ null。
 * まだ対応していないモニターの指示（{@link selectMonitorInstructions}）も添える（送ったのに
 * address-review がまだ走っていない、を見て分かるように）。
 * @param {Array<{id:(number|string), body?:string}>} comments PR の会話コメント
 * @returns {{findings:({round:number, id:(number|string|null), body:string,
 *   counts:{Must:number, Question:number, FYI:number}}|null), pendingInstructions:string[]}}
 */
function reviewFindingsView(comments) {
    const round = nextReviewFindingsRound(comments) - 1;
    const c = round > 0 ? findReviewFindingsComment(comments, round) : null;
    const findings = c ? { round, id: c.id == null ? null : c.id, body: String(c.body || ''), counts: countReviewFindings([c]) } : null;
    return { findings, pendingInstructions: selectMonitorInstructions(comments).map((x) => monitorInstructionText(x.body)) };
}

/**
 * ID 文字列（`Q1` / `q1` / `Question1` / `Must2` / `F3` / 全角数字）を正規化する（純粋関数）。
 * @param {string} token
 * @returns {{id: string, category: string, number: number}|null}
 */
function parseReviewFindingId(token) {
    if (!token) return null;
    const m = String(token).normalize('NFKC').trim()
        .match(/^(must|question|fyi|m|q|f)(\d+)$/i);
    if (!m) return null;
    const category = REF_ALIAS_TO_CATEGORY[m[1].toLowerCase()];
    const number = Number(m[2]);
    if (!number) return null;
    return { id: `${REVIEW_FINDING_ID_PREFIX[category]}${number}`, category, number };
}

/**
 * 1 コメントに含まれる指摘を抜き出す（純粋関数）。
 * - まとめコメント（マーカーあり）: ID 付き指摘をすべて（コメント内で重複除去）
 * - 旧形式（1 コメント 1 マーカー・#921）: ID なしの 1 件（後方互換）
 * - それ以外（人間のコメント等）: 空。人間が `**[Q1]**` を引用しても指摘としては数えない
 * @param {string} body
 * @returns {Array<{id: string|null, category: string, number: number|null}>}
 */
function parseReviewFindings(body) {
    if (!body) return [];
    if (parseReviewFindingsRound(body) === null) {
        const category = parseReviewFindingCategory(body);
        return category ? [{ id: null, category, number: null }] : [];
    }
    const out = [];
    const seen = new Set();
    for (const m of body.matchAll(REVIEW_FINDING_ID_MARKER_RE)) {
        const f = parseReviewFindingId(`${m[1]}${m[2]}`);
        if (f && !seen.has(f.id)) {
            seen.add(f.id);
            out.push(f);
        }
    }
    return out;
}

/**
 * まとめコメント群から ID 付き指摘を出現順・重複除去で集める（純粋関数・内部用）。
 * @param {Array<{body: string}>} comments
 * @returns {Array<{id: string, category: string, number: number}>}
 */
function collectIdentifiedFindings(comments) {
    const out = [];
    const seen = new Set();
    for (const c of comments || []) {
        if (!isAutopilotMarkerComment(c)) continue;
        for (const f of parseReviewFindings(c.body)) {
            if (f.id && !seen.has(f.id)) {
                seen.add(f.id);
                out.push(f);
            }
        }
    }
    return out;
}

/**
 * 再レビューで使う分類ごとの開始番号（既存の最大番号 + 1）を返す（純粋関数）。
 * round をまたいで連番を継続し、人間の「Q1」が曖昧にならないようにする。
 * @param {Array<{body: string}>} comments
 * @returns {{Must: number, Question: number, FYI: number}}
 */
function nextReviewFindingNumbers(comments) {
    const next = { Must: 1, Question: 1, FYI: 1 };
    for (const f of collectIdentifiedFindings(comments)) {
        if (f.number + 1 > next[f.category]) next[f.category] = f.number + 1;
    }
    return next;
}

/**
 * 分類名を大小文字を問わず正準形（`Must` / `Question` / `FYI`）にする（純粋関数・内部用）。
 * worker が手書きするメモの `"must"` を未知分類として黙って捨てないため。
 * @param {string} category
 * @returns {string|null}
 */
function normalizeReviewFindingCategory(category) {
    const lower = String(category || '').toLowerCase();
    return REVIEW_FINDING_CATEGORIES.find(c => c.toLowerCase() === lower) || null;
}

/**
 * 指摘を分類順（Must → Question → FYI）に並べ、開始番号から ID を振る（純粋関数）。
 * 分類内の順序は入力順を保つ。分類名の大小文字は正規化し、未知分類は捨てる。
 * @param {Array<{category: string}>} findings
 * @param {{Must?: number, Question?: number, FYI?: number}} [start]
 * @returns {Array<object>} 各要素に `id` を足したもの
 */
function assignReviewFindingIds(findings, start = {}) {
    const out = [];
    for (const category of REVIEW_FINDING_CATEGORIES) {
        let n = start[category] || 1;
        for (const f of findings || []) {
            if (f && normalizeReviewFindingCategory(f.category) === category) {
                out.push({ ...f, category, id: `${REVIEW_FINDING_ID_PREFIX[category]}${n}` });
                n += 1;
            }
        }
    }
    return out;
}

/**
 * 指摘の扱い（worker が書く `handling` の頭の言葉）と、まとめコメントの行の頭に出す印。上から順に見て、はじめに合うものにする。
 */
const FINDING_FLAGS = [
    { icon: '💬', label: '情報共有', re: /^見送り\s*[:：]?\s*情報共有(のみ)?/ },
    { icon: '⏭️', label: '見送り', re: /^見送り/ },
    { icon: '📤', label: '後続へ', re: /^後続へ/ },
    { icon: '👌', label: '合意のとおり', re: /^合意のとおり/ },
    { icon: '🙋', label: '人間の判断', re: /^人間の判断(に委ねる)?/ },
    { icon: '✅', label: '修正済み', re: /^修正済み/ },
];
/** 扱いが書いていない・知らない書き方のもの。見落とさないよう目立つ印にする */
const FINDING_FLAG_UNKNOWN = { icon: '⚠️', label: '要確認' };
/** 扱いごとの数を出す順。人間が見たいものを先に、見なくてよい「修正済み」を最後にする */
const FINDING_FLAG_ORDER = ['人間の判断', '要確認', '見送り', '情報共有', '後続へ', '合意のとおり', '修正済み'];

/**
 * 扱いの文を、印と残りの説明に分ける（純粋関数・内部用）。知らない書き方は「要確認」にして、文は全部残す。
 * @param {string} handling
 * @returns {{flag: {icon: string, label: string}, detail: string}}
 */
function splitFindingHandling(handling) {
    const text = String(handling || '').trim();
    const flag = FINDING_FLAGS.find(f => f.re.test(text));
    if (!flag) return { flag: FINDING_FLAG_UNKNOWN, detail: text };
    const detail = text.replace(flag.re, '').replace(/^\s*[:：]\s*/, '').replace(/^（([0-9a-f]{7,40})）/, '$1').trim();
    return { flag, detail };
}

/**
 * 1 回のレビューの全指摘を 1 コメントにまとめた本文を作る（純粋関数・#1248）。
 * 先頭にマーカー、次の行に件数サマリ、扱いごとの数、以降に分類見出しごとの `- <印> <扱い> **[ID]** \`場所\` 内容 — 説明`。
 * 扱いを行の頭に置くのは、人間が見送ったものだけを一目で拾えるようにするため。
 * @param {object} p
 * @param {number} p.round - {@link nextReviewFindingsRound} の値
 * @param {Array<{category: string, location?: string, text: string, handling?: string}>} p.findings
 * @param {{Must?: number, Question?: number, FYI?: number}} [p.start] - {@link nextReviewFindingNumbers} の値
 * @returns {string}
 */
function renderReviewFindingsComment({ round, findings, start }) {
    const assigned = assignReviewFindingIds(findings, start).map(f => ({ ...f, ...splitFindingHandling(f.handling) }));
    const counts = { Must: 0, Question: 0, FYI: 0 };
    for (const f of assigned) counts[f.category] += 1;
    const lines = [
        reviewFindingsMarker(round),
        `🤖 敵対的レビュー（round ${round}）: ${renderReviewFindingsSummary(counts)}`,
    ];
    const tally = FINDING_FLAG_ORDER.map((label) => {
        const group = assigned.filter(f => f.flag.label === label);
        if (group.length === 0) return null;
        const ids = label === '修正済み' ? '' : `（${group.map(f => f.id).join('・')}）`;
        return `${group[0].flag.icon} ${label} ${group.length} 件${ids}`;
    }).filter(Boolean);
    if (tally.length > 0) lines.push('', tally.join(' / '));
    for (const category of REVIEW_FINDING_CATEGORIES) {
        const group = assigned.filter(f => f.category === category);
        if (group.length === 0) continue;
        lines.push('', `### ${category}`);
        for (const f of group) {
            const loc = f.location ? `\`${f.location}\` ` : '';
            const detail = f.detail ? ` — ${f.detail}` : '';
            lines.push(`- ${f.flag.icon} ${f.flag.label} **[${f.id}]** ${loc}${f.text}${detail}`);
        }
    }
    if (assigned.length > 0) {
        lines.push(
            '',
            '直してほしい指摘は、モニターの「AI に直してもらう」で指示を書くか、**Request changes** で ID を指定してから'
                + ' `🙋 HITL` を外してください（例: `Q1はOK, FYI1は修正して`）。ふつうのコメントだけでは autopilot は動きません。',
        );
    }
    return [lines[0], ...lines.slice(1).map(escapeMarkers)].join('\n');
}

/** 「直さなくてよい」系の否定。fix より先に判定する（「修正しなくていい」を fix にしない） */
const REF_NO_FIX_RE = /(修正|変更|対応)(しなくて|せず|は?不要)|直さ(なくて|ず)|しないで/;
const REF_FIX_RE = /修正|直して|直す|なおして|(?<![a-z])fix(?![a-z])/i;
const REF_OK_RE = /(?<![a-z])(ok|lgtm)(?![a-z])|そのまま|問題な|了解|大丈夫|不要|スルー/i;

/**
 * 節（ID を除いた残りの文）から指示を分類する（純粋関数・内部用）。
 * @param {string} clause
 * @returns {'ok'|'fix'|'other'}
 */
function classifyFindingInstruction(clause) {
    if (REF_NO_FIX_RE.test(clause)) return 'ok';
    if (REF_FIX_RE.test(clause)) return 'fix';
    if (REF_OK_RE.test(clause)) return 'ok';
    return 'other';
}

/**
 * 節の区切り。`.` は後ろが空白/末尾のときだけ区切る（`b.js:3` のようなファイル名で節を割らない）。
 */
const REF_CLAUSE_SPLIT_RE = /[,、。\n;!?]|\.(?=\s|$)/;
/** 引用行（GitHub の Quote reply）。bot の指摘本文の「修正」等を人間の指示と取り違えないため除く */
const REF_QUOTE_LINE_RE = /^\s*>/;
/**
 * まとめコメントの行の貼り付け（`- ✅ 修正済み **[M1]** …`。画面からの貼り付けでは `- ` や `**` が落ちる）。bot の文なので、
 * 中の「修正」や別の ID を指示と読まず、ID だけを残して次の行の指示を当てる。印の無い行（人間が書いた `- [Q1] は直して`）には合わない。
 */
const REF_PASTED_LINE_RE = new RegExp(
    `^\\s*(?:[-*・]\\s+)?\\S{1,4}\\s*(?:${FINDING_FLAG_ORDER.join('|')})\\s+\\*{0,2}\\[((?:M|Q|FYI)\\d+)\\].*$`,
);
/** ID を除くと何も残らない節（「Q1, Q2は直して」の `Q1`）。指示は次の節から引き継ぐ */
const REF_ID_ONLY_RE = /^[\s・/&+]*$/;

/**
 * 人間の短い返信（例: 「Q1はOK, FYI1は修正して」）から、ID ごとの指示を抜き出す（純粋関数・#1248）。
 * 句読点・カンマ・改行で節に分け、節内の ID すべてにその節の指示を当てる。ID だけの節
 * （「Q1, Q2は直して」の `Q1`）は次に指示のある節の指示を引き継ぐ。引用行（`>`）は無視し、
 * まとめコメントの行の貼り付けは ID だけとして読む。
 * 同じ ID が複数回出たら後勝ち（言い直しを尊重）。順序は初出順。
 * - 'ok': OK / そのままで / 修正しなくていい → その指摘は変更しない
 * - 'fix': 修正して / 直して → 修正する（FYI でも人間の明示指示を優先）
 * - 'other': 質問・代案など → 返信し、必要なら修正
 * @param {string} text
 * @returns {Array<{id: string, category: string, instruction: 'ok'|'fix'|'other'}>}
 */
function parseFindingReferences(text) {
    if (!text) return [];
    const byId = new Map();
    const apply = (ids, instruction) => {
        for (const f of ids) byId.set(f.id, { id: f.id, category: f.category, instruction });
    };
    const unquoted = String(text)
        .normalize('NFKC')
        .split('\n')
        .filter(line => !REF_QUOTE_LINE_RE.test(line))
        .map(line => line.replace(REF_PASTED_LINE_RE, '$1'))
        .join('\n');
    let pending = [];
    for (const clause of unquoted.split(REF_CLAUSE_SPLIT_RE)) {
        if (!clause.trim()) continue;
        const ids = [];
        for (const m of clause.matchAll(REVIEW_FINDING_REF_RE)) {
            const f = parseReviewFindingId(`${m[1]}${m[2]}`);
            if (f) ids.push(f);
        }
        if (ids.length === 0 && pending.length === 0) continue;
        const rest = clause.replace(REVIEW_FINDING_REF_RE, ' ');
        if (ids.length > 0 && REF_ID_ONLY_RE.test(rest)) {
            pending.push(...ids);
            continue;
        }
        apply([...pending, ...ids], classifyFindingInstruction(rest));
        pending = [];
    }
    // 指示の節が続かなかった ID だけの言及は 'other'（既に指示があればそれを残す）
    apply(pending.filter(f => !byId.has(f.id)), 'other');
    return [...byId.values()];
}

/**
 * 指摘の対応を決める（純粋関数）。人間の指示があれば既定方針（{@link addressReviewPolicyFor}）より優先。
 * @param {string} category
 * @param {'ok'|'fix'|'other'|null|undefined} instruction
 * @returns {'no-change'|'fix'|'reply'|'fix-or-followup'|'fix-if-easy'|'ignore'}
 */
function resolveFindingAction(category, instruction) {
    if (instruction === 'ok') return 'no-change';
    if (instruction === 'fix') return 'fix';
    if (instruction === 'other') return 'reply';
    return addressReviewPolicyFor(category);
}

/**
 * address-review の対応計画（純粋関数・#1248）。まとめコメントの全 ID 付き指摘について、
 * 人間の返信（時系列順の本文配列。後勝ち）の指示を当て、言及の無いものは既定方針にする。
 * 存在しない ID への言及は無視。旧形式（ID なし）コメントは計画に載らない（プロンプトが従来どおり扱う）。
 * @param {Array<{body: string}>} comments - PR のコメント（まとめコメントを含む）
 * @param {string[]} humanTexts - 人間の返信本文（古い順）
 * @returns {Array<{id: string, category: string, action: 'no-change'|'fix'|'reply'|'fix-or-followup'|'fix-if-easy'|'ignore', source: 'human'|'policy'}>}
 */
function planAddressReview(comments, humanTexts) {
    const refs = new Map();
    for (const text of humanTexts || []) {
        for (const r of parseFindingReferences(text)) refs.set(r.id, r);
    }
    return collectIdentifiedFindings(comments).map(f => {
        const ref = refs.get(f.id);
        return {
            id: f.id,
            category: f.category,
            action: resolveFindingAction(f.category, ref ? ref.instruction : null),
            source: ref ? 'human' : 'policy',
        };
    });
}

/**
 * 人間や AI が書いた文の中の目印（HTML コメントの始まり）を、文字に崩す（純粋関数・#6106）。
 * 段や番を決める側は、autopilot の Bot のコメントなら本文のどこにある目印でも読む。書いた文をそのまま載せると、
 * 記録を写しただけの言葉が目印として読まれる。Bot のコメント・Issue の本文に文を載せる所は、必ずこれを通す。
 * GitHub の画面では、書いたとおりに見える（` で囲んだ中だけは `&lt;` がそのまま見える）。コードブロックに入れる所は崩し方が違う（task-issues.js の codeBlock）。
 * @param {string} text
 * @returns {string}
 */
function escapeMarkers(text) {
    return String(text).split('<!--').join('&lt;!--');
}

/**
 * GitHub に surface してよい文字列へサニタイズする（純粋関数）。
 *
 * worker の error 理由・watchdog の失敗理由には、コマンド出力由来の機密
 * （トークン・API キー・秘密鍵・URL クエリ等）が混入しうる。Blocked コメントとして
 * GitHub に投稿する前に必ずこれを通す。完全性より安全側に倒す（過剰 redact は許容）。
 * 生ログはローカル（daemon ログ / worktree）で確認する運用。
 * @param {string} text
 * @param {number} [maxLen] 最大長（既定 600。超過は切り詰めて明示）
 * @returns {string}
 */
function sanitizeForSurface(text, maxLen = 600) {
    if (!text) return '';
    let s = String(text);
    const patterns = [
        // GitHub トークン（ghp_/gho_/ghu_/ghs_/ghr_ + fine-grained PAT）
        /gh[pousr]_[A-Za-z0-9_]{16,}/g,
        /github_pat_[A-Za-z0-9_]{20,}/g,
        // AWS アクセスキー / セッションキー
        /(?:AKIA|ASIA)[0-9A-Z]{16}/g,
        // Google API キー
        /AIza[0-9A-Za-z_-]{30,}/g,
        // Slack トークン
        /xox[baprs]-[A-Za-z0-9-]{10,}/g,
        // JWT
        /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
        // PEM 秘密鍵ブロック
        /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
    ];
    for (const re of patterns) s = s.replace(re, '[REDACTED]');
    // stg のログインを飛ばすトークン（#1393）。短い値も伏せ、キー名と他のパラメータは残す。
    // `<DEV_BYPASS_TOKEN>` / `$DEV_BYPASS_TOKEN` のようなキー名だけのプレースホルダーは通す。
    const secretValue = '(?![<$])("[^"]*"|\'[^\']*\'|[^\\s&#"\'<>]+)';
    s = s.replace(new RegExp(`(DEV_BYPASS_TOKEN["']?\\s*[=:]\\s*)${secretValue}`, 'gi'), '$1[REDACTED]');
    s = s.replace(new RegExp(`(\\bdevlogin=)${secretValue}`, 'gi'), '$1[REDACTED]');
    // Authorization ヘッダ（長さを問わず値を伏せる）
    s = s.replace(new RegExp(`(\\bBearer\\s+)${secretValue}`, 'gi'), '$1[REDACTED]');
    // 機密らしい変数名の KEY=value / KEY: value
    s = s.replace(
        /([A-Za-z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|PRIVATE_?KEY)[A-Za-z0-9_]*\s*[=:]\s*)("[^"]*"|'[^']*'|\S+)/gi,
        '$1[REDACTED]',
    );
    // URL のクエリ文字列（presigned URL / トークン入り URL 対策）。
    // 決まった utm_ だけで、値が短い英小文字・数字のときは残す（宣伝の文案のリンクを、そのままコピーできるように）。
    // ほかの項目が 1 つでも混ざれば、まるごと伏せる。後ろに続いてよいのは、文や Markdown の閉じの記号だけ。
    const utm = 'utm_(?:source|medium|campaign|term|content)=[a-z0-9_-]{1,30}';
    const utmOnly = new RegExp(`^${utm}(?:&${utm})*[)\\]\\x60*.,、。」）]*$`);
    s = s.replace(/(https?:\/\/[^\s?"'<>]+)\?([^\s"'<>]*)/g, (whole, base, query) =>
        utmOnly.test(query) ? whole : `${base}?[REDACTED]`,
    );
    if (s.length > maxLen) s = `${s.slice(0, maxLen)}…（切り詰め。全文はローカルログ参照）`;
    return s;
}

/**
 * 認証系エラーとみなす語彙（#949 / #982）。行ごとに由来をコメントする。
 *
 * `bin/bot-token` が取れない＝認証/クレデンシャルの問題なので、bot-token・SSO・OIDC・
 * Secrets Manager 由来の失敗はすべてここに含める（daemon が exit(1) せず auto-pause で耐え、
 * 再認証で auto-resume するため）。過剰マッチを避けるため、対象は上記 4 種に限定し、
 * AWS 一般や汎用ネットワーク断（ECONNRESET / 認証と無関係なエンドポイント接続断）は含めない。
 */
const AUTH_ERROR_PATTERNS = [
    // #949: SSO / クレデンシャル失効の代表語彙
    '認証が失効',
    'AWS 認証',
    'aws sso login',
    'token has expired',
    'refresh failed',
    'token.*(expired|invalid)',
    'expired.*token',
    'sso.*(session|token|login)',
    'Unable to locate credentials',
    'security token',
    // #982: bin/bot-token 実行失敗そのもの（"Command failed: /app/bin/bot-token" / die の "bot-token:" 前置）。
    // bot-token が取れない時点で認証不能なので、失敗理由を問わず auto-pause に倒す。
    'bot-token',
    // #982: Secrets Manager から GitHub App 秘密鍵を取得できない
    'secretsmanager\\s+get-secret-value',
    // #982: SSO / OIDC エンドポイントへ接続できない（一時的な到達不能も再認証待ちに倒す）。
    //       認証と無関係なエンドポイント断まで拾わないよう oidc / sso を伴う場合だけ拾う。
    'Could not connect to the endpoint URL.*(oidc|sso)',
    // #982: SSO トークンキャッシュが無い（`aws sso login` 前 / キャッシュ失効）
    'Error loading SSO Token',
    'Token for .+ does not exist',
];
const AUTH_ERROR_RE = new RegExp(AUTH_ERROR_PATTERNS.join('|'), 'i');

/**
 * 認証が通ったときに daemon の state へ当てる差分（純粋関数・#1510）。
 * auth で落ちた pause だけを外し、人間・usage の pause は残す（`pausedBy` の区別を保つ不変条件）。
 * 稼働中の回復（checkAuthHealth）と起動待ちからの回復（bootProjectInfo）の両方が使う。
 * @param {{pausedBy?: (string|null)}} state
 * @returns {{authError: null, paused?: boolean, pausedBy?: null}}
 */
function authRecoveryPatch(state) {
    if (state && state.pausedBy === 'auth') return { paused: false, pausedBy: null, authError: null };
    return { authError: null };
}

/**
 * モニタ・/status に出す認証まわりの案内の種類を決める（純粋関数・#1510）。
 * - `starting`: 起動中で Project 情報を取っている（認証エラーは無い）
 * - `boot-rate-limit`: 起動待ちで、GitHub のレート制限が戻るのを待っている（#2384）
 * - `boot-auth`: 起動待ちで、Bot のトークンが取れない（鍵のファイル・GitHub App の設定など）
 * - `auth`: 稼働中に Bot のトークンが取れなくなった（従来の auto-pause）
 * - null: 案内なし
 * @param {{booting?: boolean, authError?: (string|null), bootWait?: (object|null)}} state
 * @returns {('starting'|'boot-rate-limit'|'boot-auth'|'auth'|null)}
 */
function authNoticeKind(state) {
    const s = state || {};
    if (s.booting) {
        if (!s.authError) return s.bootWait && s.bootWait.reason === 'rate-limit' ? 'boot-rate-limit' : 'starting';
        return 'boot-auth';
    }
    return s.authError ? 'auth' : null;
}

/**
 * `bin/bot-token` が失敗したときに stdout へ出す番兵（#2534）。`bin/bot-token` /
 * `bin/bot-gh` / `bin/bot-git` も同じ値を持つ（変えるときは 4 か所をそろえる）。
 * 空の `GH_TOKEN` だと gh が個人の認証へ黙って戻るので、空ではなく必ず 401 になる値を出す。
 */
const BOT_TOKEN_UNAVAILABLE = 'BOT_TOKEN_UNAVAILABLE';

/**
 * `bin/bot-token` の stdout から Bot のトークンを取り出す純粋関数（#2534）。
 * 空や番兵は「トークンが取れない」なので、`isAuthError` が拾う文言で throw する
 * （空のトークンをキャッシュして書き込みに使うと、gh が個人の名義で動くため）。
 * @param {string|null|undefined} stdout `bin/bot-token` の出力
 * @returns {string} トークン
 */
function botTokenFromOutput(stdout) {
    const token = String(stdout || '').trim();
    if (!token || token === BOT_TOKEN_UNAVAILABLE) {
        throw new Error('bot-token: Bot のトークンが取れません（~/.config/smalruby-bot/private-key.pem と bin/bot-token --whoami を確認）');
    }
    return token;
}

/**
 * 認証系エラー（AWS SSO 失効・bot-token 取得不能等）かを判定する純粋関数。
 *
 * `bin/bot-token` は SSO 失効時に「AWS 認証が失効/未設定…」を stderr に出して die する。
 * `project.botToken()` はそれを execFile の失敗として throw するため、error の
 * `message` と `stderr` の双方を突き合わせる。tick の途中でこの種のエラーが飛んでも
 * プロセスを落とさず auto-pause（pausedBy='auth'）へ合流させるための分類器（#949）。
 * bot-token / SSO / OIDC / Secrets Manager 由来の失敗を広く拾う（#982）。
 * @param {Error|string|null|undefined} err 判定対象（Error / 文字列いずれも可）
 * @returns {boolean} 認証系エラーなら true
 */
function isAuthError(err) {
    if (!err) return false;
    const text =
        typeof err === 'string'
            ? err
            : `${err.message || ''}\n${err.stderr || ''}`;
    if (!text.trim()) return false;
    return AUTH_ERROR_RE.test(text);
}

/**
 * rate_limit の閾値（設定で上書きできる）。{@link rateLimitPlan} とモニターの「残API」の窓（#3076）が同じ値を使う。
 * @param {{skip?:number, warn?:number}|null|undefined} thresholds
 * @returns {{skip:number, warn:number}}
 */
function rateThresholdsOf(thresholds) {
    return { skip: 200, warn: 500, ...(thresholds || {}) };
}

/**
 * rate_limit の残量から実行計画を立てる（純粋関数）。
 * 入力はトークン別の残量（例 { bot: {core:{remaining,limit}, graphql:{...}}, read: {...} }）。
 * 最小残量が閾値を割ったら**低優先処理（PR 面投影・俯瞰ボード更新）をスキップ**して
 * dispatch・merge 検知など本流に予算を残す。取得できなかったトークン/リソースは無視する。
 * @param {object} limitsByToken トークン名 → { core: {remaining, limit}, graphql: {remaining, limit} }
 * @param {object} [thresholds] { skip: 200, warn: 500 }
 * @returns {{minRemaining: number|null, minAt: string|null, warn: boolean, skipLowPriority: boolean}}
 */
function rateLimitPlan(limitsByToken, thresholds = {}) {
    const t = rateThresholdsOf(thresholds);
    let minRemaining = null;
    let minAt = null;
    for (const [tokenName, resources] of Object.entries(limitsByToken || {})) {
        for (const [resName, r] of Object.entries(resources || {})) {
            if (!r || typeof r.remaining !== 'number') continue;
            if (minRemaining === null || r.remaining < minRemaining) {
                minRemaining = r.remaining;
                minAt = `${tokenName}/${resName}`;
            }
        }
    }
    if (minRemaining === null) return { minRemaining: null, minAt: null, warn: false, skipLowPriority: false };
    return {
        minRemaining,
        minAt,
        warn: minRemaining < t.warn,
        skipLowPriority: minRemaining < t.skip,
    };
}

/**
 * GitHub のレート制限（一次・二次）で失敗したかを判定する純粋関数（#2384）。
 * 起動時の `gh project field-list` が `GraphQL: API rate limit exceeded for installation ID ...`
 * で落ちると、以前は daemon が exit 1 → supervisor が再起動 → また落ちる、を繰り返していた。
 * この判定で拾ったものは exit せず、HTTP を立てたまま起動を待つ（{@link bootRateLimitWait}）。
 * @param {Error|string|null|undefined} err
 * @returns {boolean}
 */
function isRateLimitError(err) {
    if (!err) return false;
    const text = typeof err === 'string' ? err : `${err.message || ''}\n${err.stderr || ''}`;
    return /rate limit exceeded|secondary rate limit|API rate limit/i.test(text);
}

/**
 * 読み取りのトークンを「使い切り」と覚える既定の長さ（#2690）。応答からリセット時刻が取れないとき
 * （gh のエラーは応答の頭を出さないことが多い）は、GitHub の 1 時間の窓に合わせて 1 時間とする。
 */
const READ_EXHAUSTION_DEFAULT_MS = 60 * 60_000;

/**
 * エラーの文に `X-RateLimit-Reset: <epoch 秒>` があればそのリセット時刻を返す純粋関数（#2690）。
 * `gh api -i` などで応答の頭が付いてきたときだけ取れる。
 * @param {Error|string|null|undefined} err
 * @returns {number|null} リセット時刻（ms epoch）
 */
function rateLimitResetFromError(err) {
    if (!err) return null;
    const text = typeof err === 'string' ? err : `${err.message || ''}\n${err.stderr || ''}`;
    const m = /X-RateLimit-Reset:\s*(\d+)/i.exec(text);
    if (!m) return null;
    const n = Number(m[1]);
    return n < 1e12 ? n * 1000 : n;
}

/**
 * 読み取りのトークンが上限のエラーを返したときの「使い切り」の期間を決める純粋関数（#2690）。
 * `rate_limit` の口は同じ人の別のトークンの消費を数えないことがあり（実測で残り 3054 と答えたのに
 * 実際は 0）、実際の応答のエラーのほうを信じる。リセット時刻が取れない・過去なら 1 時間。
 * @param {Error|string} err 上限のエラー
 * @param {number} nowMs いまの時刻（ms epoch）
 * @returns {{since:number, until:number}}
 */
function readExhaustionFromError(err, nowMs) {
    const reset = rateLimitResetFromError(err);
    const until = reset !== null && reset > nowMs ? reset : nowMs + READ_EXHAUSTION_DEFAULT_MS;
    return { since: nowMs, until };
}

/**
 * いま読み取りのトークンが「使い切り」か（#2690）。期限を過ぎたら false（= 読み取りのトークンに戻る）。
 * @param {{until:number}|null} exhaustion
 * @param {number} nowMs
 * @returns {boolean}
 */
function isReadExhausted(exhaustion, nowMs) {
    return !!(exhaustion && typeof exhaustion.until === 'number' && nowMs < exhaustion.until);
}

/**
 * その失敗を Bot のトークンで 1 回流し直すかを決める純粋関数（#2690）。
 * 流し直すのは **読み取りのトークン**での上限のエラーだけ。Bot で書いたもの（名義が見える書き込み）や、
 * 読みも Bot の設定（`AUTOPILOT_READS=bot`）では流し直さない。
 * @param {{token:string, readToken:string, botToken:string, error:any}} p
 * @returns {boolean}
 */
function shouldRetryReadWithBot({ token, readToken, botToken, error }) {
    if (!token || !readToken || token !== readToken || token === botToken) return false;
    return isRateLimitError(error);
}

/**
 * rate_limit の口の残りに「使い切り」を重ねる純粋関数（#2690）。使い切りのあいだは read の GraphQL を
 * 残り 0 として {@link rateLimitPlan} に渡し、低い優先の処理を止める（rate_limit の口の答えより実際の応答を優先）。
 * @param {object} limitsByToken {@link rateLimitPlan} の入力
 * @param {{until:number}|null} exhaustion
 * @param {number} nowMs
 * @returns {object} 使い切りでなければ入力そのまま
 */
function withReadExhaustion(limitsByToken, exhaustion, nowMs) {
    if (!isReadExhausted(exhaustion, nowMs)) return limitsByToken;
    const read = (limitsByToken && limitsByToken.read) || {};
    const graphql = { ...(read.graphql || {}), remaining: 0, reset: Math.floor(exhaustion.until / 1000) };
    return { ...(limitsByToken || {}), read: { ...read, graphql } };
}

const CLOCK_HM_FORMAT = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/**
 * ms epoch を日本時間の `HH:MM` にする（#2690。時計は持ち込まず、渡された時刻を整えるだけ）。
 * daemon はコンテナ（TZ=UTC）で動くので、手元の時刻（getHours）だと人間の時計と 9 時間ずれる。
 * モニターの日時（`Asia/Tokyo` 指定）とそろえる。
 * @param {number} ms
 * @returns {string}
 */
function clockHm(ms) {
    return CLOCK_HM_FORMAT.format(ms);
}

/**
 * `/status` とモニターの最下部の帯に出す文（#2690）。使い切りのあいだだけ文を返し、ほかは null。
 * @param {{until:number}|null} exhaustion
 * @param {number} nowMs
 * @returns {string|null}
 */
function readFallbackNotice(exhaustion, nowMs) {
    if (!isReadExhausted(exhaustion, nowMs)) return null;
    return `読み取りのトークンを使い切り・${clockHm(exhaustion.until)} まで Bot で読んでいます`;
}

/**
 * 人間のボタンの口（`POST /delegate` など）が上限で失敗したときに返す文（#2690）。gh のコマンド行は入れず、
 * 何が起きたかといつ戻るかだけを書く。上限のエラーでなければ null（呼び出し側がふつうに伏せて出す）。
 * 戻る時刻は、応答のリセット時刻 → 読み取りの使い切りの期限（Bot で流し直した読み取りのとき）→ いまから 1 時間、の順に使う。
 * @param {Error|string} err
 * @param {{exhaustion?:object|null, nowMs:number}} ctx
 * @returns {string|null}
 */
function rateLimitSurfaceMessage(err, { exhaustion = null, nowMs }) {
    if (!isRateLimitError(err)) return null;
    const reset = rateLimitResetFromError(err);
    // 読み取りの使い切りの期限は、読み取りを Bot で流し直した失敗のときだけ使う（Bot の書き込みの上限とは別の窓）
    const readBack = err && err.readFallbackTried && isReadExhausted(exhaustion, nowMs) ? exhaustion.until : null;
    const back = reset !== null && reset > nowMs ? reset : readBack || nowMs + READ_EXHAUSTION_DEFAULT_MS;
    if (err && err.readFallbackTried) {
        return `GitHub の読み取りの上限に達しました（${clockHm(back)} に戻ります）。Bot のトークンで流し直しても通りませんでした`;
    }
    return `GitHub の上限に達しました（${clockHm(back)} に戻ります）`;
}

/** 起動時のレート制限待ち: 1 回に待つ最短・最長（ms）。最長を過ぎたら残量を見直す */
const BOOT_RATE_LIMIT_MIN_WAIT_MS = 30_000;
const BOOT_RATE_LIMIT_MAX_WAIT_MS = 10 * 60_000;
/** リセット時刻ちょうどではなく少し後に取り直す（時計のずれ） */
const BOOT_RATE_LIMIT_RESET_SLACK_MS = 10_000;

/**
 * 起動時にレート制限で失敗したとき、次に取り直すまで待つ時間を決める（純粋関数・#2384）。
 * `gh api rate_limit` の結果（残量 0 の資源の `reset`・epoch 秒）が分かればリセットの少し後まで待つ。
 * 分からない（二次レート制限・rate_limit の取得失敗）ときは 30 秒から倍々で待つ。
 * どちらも 1 回は最長 10 分で区切り、その時点で残量を見直す。
 * @param {object|null} limits project.getRateLimit の結果 { core:{remaining,reset}, graphql:{...} }
 * @param {number} nowMs いまの時刻（ms epoch）
 * @param {number} attempt これまでに待った回数（0 始まり）
 * @returns {{waitMs:number, resetAt:(number|null)}} resetAt はリセット時刻（ms epoch・分からなければ null）
 */
function bootRateLimitWait(limits, nowMs, attempt = 0) {
    let resetAt = null;
    for (const r of Object.values(limits || {})) {
        if (!r || typeof r.remaining !== 'number' || r.remaining > 0) continue;
        if (typeof r.reset !== 'number' || !Number.isFinite(r.reset)) continue;
        const ms = r.reset < 1e12 ? r.reset * 1000 : r.reset;
        if (resetAt === null || ms > resetAt) resetAt = ms;
    }
    const clamp = (ms) => Math.min(BOOT_RATE_LIMIT_MAX_WAIT_MS, Math.max(BOOT_RATE_LIMIT_MIN_WAIT_MS, ms));
    if (resetAt !== null && resetAt > nowMs) {
        return { waitMs: clamp(resetAt - nowMs + BOOT_RATE_LIMIT_RESET_SLACK_MS), resetAt };
    }
    const n = Math.max(0, Math.min(20, Math.floor(attempt) || 0));
    return { waitMs: clamp(BOOT_RATE_LIMIT_MIN_WAIT_MS * 2 ** n), resetAt: null };
}

/**
 * 人間の pause を残すファイルの中身から、起動時に当てる state の差分を作る（純粋関数・#2384）。
 * 人間が止めた daemon が crash → supervisor の再起動で止まっていない状態から始まり、
 * 人間の知らないうちに tick を回したため、人間の pause だけはファイルに残して起動時に戻す。
 * auth / usage の auto-pause は残さない（起動時に改めて判定するので、残すと解けなくなる）。
 * @param {object|null} saved ファイルの JSON（無い・壊れていれば null）
 * @returns {{paused:true, pausedBy:'human', pausedAt:(string|null)}|null}
 */
function restoredHumanPause(saved) {
    if (!saved || typeof saved !== 'object' || saved.pausedBy !== 'human') return null;
    return { paused: true, pausedBy: 'human', pausedAt: typeof saved.pausedAt === 'string' ? saved.pausedAt : null };
}

/**
 * いまの state で人間の pause のファイルをどうするか（純粋関数・#2384）。
 * 人間の pause 中なら残す、それ以外（再開・auth / usage の pause）なら消す。
 * @param {{paused?:boolean, pausedBy?:(string|null)}} state
 * @returns {'write'|'remove'}
 */
function humanPauseFileAction(state) {
    return state && state.paused && state.pausedBy === 'human' ? 'write' : 'remove';
}

/**
 * Claude 使用量による自動 pause の既定閾値（%・#1193）。セッション（five_hour）が 90% /
 * 週間（seven_day）が 95% 以上で新規ディスパッチを止める。100% に達すると worker が
 * プロンプトを受け付けず `stalled; restart limit reached` で Blocked になる（#1192）ため、
 * 手前で止める。settings の `usagePause` で上書きできる（settings.js の resolveUsagePauseThresholds）。
 */
const DEFAULT_USAGE_PAUSE_THRESHOLDS = { session: 90, weekly: 95 };

/** 使用量枠の評価順（両方超えたときの reason は先に来た方） */
const USAGE_WINDOWS = ['session', 'weekly'];

/**
 * 枠ごとの「resetsAt が取れないときの読み値の寿命」（ms）。resetsAt があればそれを過ぎた
 * 読み値は「枠がリセット済み」として判定に使わない。無いときは枠の長さで古さを打ち切る
 * （セッション 5 時間 / 週間 7 日）。強制再開の期限のフォールバックにも使う。
 */
const USAGE_WINDOW_FALLBACK_MS = { session: 5 * 3600_000, weekly: 7 * 86400_000 };

/**
 * usage の resetsAt（秒 or ms epoch）を ms に正規化する。無効値は null。
 * @param {*} resetsAt
 * @returns {number|null}
 */
function usageResetMs(resetsAt) {
    if (typeof resetsAt !== 'number' || !Number.isFinite(resetsAt) || resetsAt <= 0) return null;
    return resetsAt < 1e12 ? resetsAt * 1000 : resetsAt;
}

/**
 * 1 枠の読み値を判定に使えるかを見て、使えるなら {percent, resetMs} を返す。
 * - 値が無い → null（判定しない＝止めない）
 * - resetsAt を過ぎている → null（枠はリセット済み。worker 非稼働で usage ファイルが
 *   据え置きでも、リセット後は自動再開できる）
 * - resetsAt が無く、updatedAt から枠の長さ以上経っている → null（古い）
 * @returns {{percent:number, resetMs:(number|null)}|null}
 */
function usageWindowReading(usage, window, nowMs) {
    const w = usage && usage[window];
    if (!w || typeof w.percent !== 'number' || Number.isNaN(w.percent)) return null;
    const resetMs = usageResetMs(w.resetsAt);
    if (resetMs != null) {
        if (nowMs >= resetMs) return null;
    } else {
        const updated = toMs(usage.updatedAt);
        if (!updated || nowMs - updated >= USAGE_WINDOW_FALLBACK_MS[window]) return null;
    }
    return { percent: w.percent, resetMs };
}

/**
 * Claude 使用量から自動 pause の要否を決める（純粋関数・#1193）。
 *
 * - 枠ごとに `percent >= threshold` なら超過。値が無い / 枠がリセット済み / 古い枠は判定しない
 * - 超過枠に**有効な強制再開（override）**があれば pause しない（`forced` に載せて UI が期限を出す）
 * - override は枠ごと（セッションで強制しても週間の超過では改めて pause する）
 * - override の期限（その枠の次のリセット時刻）を過ぎたら自動で外れる（返り値の `overrides` は
 *   期限切れを除いたもの。daemon はこれで state を置き換える）
 *
 * pausedBy の扱い（human を上書きしない等）は {@link usagePauseAction} が決める。
 * @param {{session:object|null, weekly:object|null, updatedAt:number}|null} usage state.claudeUsage
 * @param {{session:number, weekly:number}} [thresholds] 閾値（%）
 * @param {object} [overrides] 枠 → { resetsAt(ms), percent, forcedAt }
 * @param {number|string} nowMs 現在時刻
 * @returns {{pause:boolean, window:(string|null), percent:(number|null), threshold:(number|null),
 *   resetsAt:(number|null), thresholds:object, forced:object[], overrides:object}}
 */
function usagePausePlan(usage, thresholds, overrides, nowMs) {
    const now = toMs(nowMs);
    const t = { ...DEFAULT_USAGE_PAUSE_THRESHOLDS, ...(thresholds || {}) };
    const liveOverrides = {};
    for (const [window, ov] of Object.entries(overrides || {})) {
        if (ov && toMs(ov.resetsAt) > now) liveOverrides[window] = ov;
    }
    const forced = [];
    let trigger = null;
    for (const window of USAGE_WINDOWS) {
        const r = usageWindowReading(usage, window, now);
        if (!r || typeof t[window] !== 'number' || r.percent < t[window]) continue;
        const ov = liveOverrides[window];
        if (ov) {
            forced.push({ window, percent: r.percent, threshold: t[window], resetsAt: toMs(ov.resetsAt) });
        } else if (!trigger) {
            trigger = { window, percent: r.percent, threshold: t[window], resetsAt: r.resetMs };
        }
    }
    return {
        pause: !!trigger,
        window: trigger ? trigger.window : null,
        percent: trigger ? trigger.percent : null,
        threshold: trigger ? trigger.threshold : null,
        resetsAt: trigger ? trigger.resetsAt : null,
        thresholds: t,
        forced,
        overrides: liveOverrides,
    };
}

/**
 * 強制再開で付ける override を計算する（純粋関数・#1193）。いま閾値を超えている枠すべてに
 * 「その枠の次のリセット時刻まで」の override を付ける（超えていない枠には付けない。
 * あとから週間が超えたら週間側で改めて pause させるため）。resetsAt が取れない枠は
 * 枠の長さ（{@link USAGE_WINDOW_FALLBACK_MS}）を期限にする。
 * @param {object|null} usage
 * @param {object} [thresholds]
 * @param {object} [overrides] 既存の override（期限内のものは引き継ぐ）
 * @param {number|string} nowMs
 * @returns {object} 新しい overrides（枠 → { resetsAt(ms), percent, forcedAt }）
 */
function usageForceOverrides(usage, thresholds, overrides, nowMs) {
    const now = toMs(nowMs);
    const t = { ...DEFAULT_USAGE_PAUSE_THRESHOLDS, ...(thresholds || {}) };
    const out = { ...usagePausePlan(usage, t, overrides, now).overrides };
    for (const window of USAGE_WINDOWS) {
        const r = usageWindowReading(usage, window, now);
        if (!r || typeof t[window] !== 'number' || r.percent < t[window]) continue;
        if (out[window]) continue;
        out[window] = {
            resetsAt: r.resetMs != null ? r.resetMs : now + USAGE_WINDOW_FALLBACK_MS[window],
            percent: r.percent,
            forcedAt: now,
        };
    }
    return out;
}

/**
 * usage pause 計画を現在の pause 状態に当てはめ、取るべき操作を返す（純粋関数・#1193）。
 * - 未 pause で計画が pause → `'pause'`（pausedBy='usage'）
 * - pausedBy='usage' で計画が pause でない → `'resume'`（枠リセット・強制再開・閾値変更）
 * - **人間 / 認証の pause は上書きしない**（auth の auto-pause と同じ規約）。usage の自動再開も
 *   pausedBy='usage' のときだけ
 * @param {{paused:boolean, pausedBy:(string|null)}} current
 * @param {{pause:boolean}} plan
 * @returns {'pause'|'resume'|null}
 */
function usagePauseAction(current, plan) {
    const paused = !!(current && current.paused);
    const by = current && current.pausedBy;
    if (plan && plan.pause) return paused ? null : 'pause';
    return paused && by === 'usage' ? 'resume' : null;
}

/**
 * closed 状態の一括確認の対象 issue 番号を選ぶ（純粋関数・問い合わせ対象の限定）。
 * - **ステータス限定**: 終端（Close/Done）は除外（既に整合済み。定常問い合わせしない）
 * - **ラベル限定**: `🤖 autopilot` ラベル付き = autopilot 管理対象だけを見る
 *   （ラベルは label healing が非終端 item に毎 tick 担保するので、初回 tick 以降は全対象が持つ）
 * - **例外: ラベルが付く前の New Item（Status が空）で、daemon が担当するもの**も見る（#2543）。
 *   Project に入れたときに Status 無しで入った閉じた sub-issue は、ラベルが付く前に triage へ拾われるため。
 *   担当（{@link ownsItem}）に限るので数は少なく、ここで拾った閉じた item は triage へ回る item と同じ集合。
 *   assignee 未設定（単一 daemon の従来運用）は triage が New Item を全件拾うので、確認も全件にそろう。
 *   reconcile（{@link selectClosedToReconcile}）は担当を見ないが、closedSet には担当の item しか増えないので、
 *   daemon の担当でない item の Status を Close に書くことは無い。
 * 旧実装の「リポジトリ全体の closed 一覧（最大 1000 件）を毎 tick 取得」を置き換える。
 * @param {object[]} items Project items
 * @param {{assignee?: string|null}} [opts] daemon の担当（--assignee）
 * @returns {number[]} state を確認すべき issue 番号
 */
function selectClosedCheckIssues(items, opts = {}) {
    const labeled = (it) => Array.isArray(it.labels) && it.labels.includes(AUTOPILOT_LABEL);
    const ownedNewItem = (it) => (it.status || 'New Item') === 'New Item' && ownsItem(it, opts.assignee);
    return (items || [])
        .filter((it) => it && !TERMINAL_STATUSES.has(it.status) && (labeled(it) || ownedNewItem(it)))
        .map((it) => it.issue);
}

/**
 * watchdog の状態を評価して次アクションを返す（純粋関数）。
 * 完了の権威は「結果ファイルの存在」。それ以外はタイマーで stuck を処理する。
 * @param {object} state
 * @param {boolean} state.resultPresent 結果ファイルが書かれたか
 * @param {boolean} state.ready claude が入力受付可能になったか
 * @param {boolean} state.dead claude プロセスが終了したか（結果なしで死んだ）
 * @param {number} state.elapsedMs 起動からの経過
 * @param {number} state.idleMs pane が変化していない時間
 * @param {number} state.restarts これまでの再起動回数
 * @param {object} cfg
 * @param {number} cfg.tReadyMs 起動完了の許容時間（課題1）
 * @param {number} cfg.tIdleMs 無変化で stuck とみなす時間（課題2）
 * @param {number} cfg.tMaxMs 絶対上限（課題3）
 * @param {number} cfg.maxRestarts 再起動上限
 * @returns {{action: 'collect'|'wait'|'restart'|'fail', reason: string}}
 */
function evaluate(state, cfg) {
    // 1. 結果ファイルが書かれていれば最優先で回収（done/hitl/error は中身で判定）
    if (state.resultPresent) {
        return { action: 'collect', reason: 'result file present' };
    }
    // 3. 絶対上限超過は即失敗（暴走の最終防壁・課題3）
    if (state.elapsedMs > cfg.tMaxMs) {
        return { action: 'fail', reason: `exceeded tMax (${cfg.tMaxMs}ms)` };
    }
    // 対話プロンプト（許可/確認/選択）で人間入力待ちになった → 待たず HITL に落とす。
    // worker は非対話運用。auto mode でも判断を要する操作で稀にプロンプトが出うるが、
    // その場合は「質問せず打ち切って HITL」（restart はしない＝同じプロンプトの再発を避ける）。
    if (state.promptingMs > cfg.tPromptMs) {
        return { action: 'hitl', reason: `interactive prompt awaiting human input (auto-HITL after ${cfg.tPromptMs}ms)` };
    }
    const canRestart = state.restarts < cfg.maxRestarts;
    // 4. 結果なしでプロセスが死んだ（課題4）
    if (state.dead) {
        return canRestart
            ? { action: 'restart', reason: 'process exited without result' }
            : { action: 'fail', reason: 'process exited without result; restart limit reached' };
    }
    // 1. 起動できず入力受付に至らない（課題1）
    if (!state.ready && state.elapsedMs > cfg.tReadyMs) {
        return canRestart
            ? { action: 'restart', reason: `not ready within tReady (${cfg.tReadyMs}ms)` }
            : { action: 'fail', reason: 'not ready; restart limit reached' };
    }
    // 2. 入力受付後に長時間無変化＝インタビュー等で停止（課題2）
    if (state.ready && state.idleMs > cfg.tIdleMs) {
        return canRestart
            ? { action: 'restart', reason: `idle/stalled beyond tIdle (${cfg.tIdleMs}ms)` }
            : { action: 'fail', reason: 'stalled; restart limit reached' };
    }
    return { action: 'wait', reason: 'in progress' };
}

// 入力欄の行の印（Claude Code の入力は `❯ ` で始まる。古い版は `│ > `）
const INPUT_MARKER_RE = /^[\s│]*[❯>](\s|$)/;
// 比べるときに落とす文字（空白・折り返し・枠線）
const COMPACT_RE = /[\s│╭╮╰╯─━┃]/g;
// 入力欄に残っているかを見る、送った文の頭の長さ（折り返しで切れても一致する長さ）
const INPUT_PROBE_LEN = 24;

/**
 * 送った指示の文が、まだ入力欄に残っているか（純粋関数・#2504）。
 * 重いときに Enter だけが捨てられると、文が入力欄に残る。そこへ文と Enter を送り直すと
 * 文がつながるだけで送信されないので、残っていれば Enter だけを送る。
 * 入力欄 = 画面の最後の `❯` / `>` の行から下（無ければ下の 12 行）。空白と枠線を落として比べる。
 * @param {string} screen いま見えている画面の文字
 * @param {string} text 送った文
 * @returns {boolean}
 */
function promptStillInInput(screen, text) {
    const probe = String(text || '').replace(COMPACT_RE, '').slice(0, INPUT_PROBE_LEN);
    if (!probe) return false;
    const lines = String(screen || '').split('\n');
    let start = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
        if (INPUT_MARKER_RE.test(lines[i])) { start = i; break; }
    }
    const region = lines.slice(start >= 0 ? start : Math.max(0, lines.length - 12)).join('');
    return region.replace(COMPACT_RE, '').includes(probe);
}

/** 受理を待つ時間を延ばす上限の倍率 */
const ACCEPT_WINDOW_MAX_FACTOR = 4;

/**
 * 受理を待つ時間を、マシンの重さに合わせて延ばす（純粋関数・#2504）。
 * 1 CPU あたりの loadavg が 1 を超えたら、その倍率で延ばす（上限 4 倍）。値が取れなければそのまま。
 * 負荷の値は daemon が読んで渡す（scheduler と同じ `readResources` の値）。
 * @param {number} baseMs 既定の待ち時間（`acceptWindowMs`）
 * @param {{load1:(number|null), cpus:(number|null)}} [resources]
 * @returns {number}
 */
function acceptWindowFor(baseMs, resources = {}) {
    const { load1, cpus } = resources || {};
    if (typeof load1 !== 'number' || !cpus) return baseMs;
    const factor = Math.min(ACCEPT_WINDOW_MAX_FACTOR, Math.max(1, load1 / cpus));
    return Math.round(baseMs * factor);
}

/**
 * 送った指示が受理されないときに、次に何をするかを決める（純粋関数・#2504）。
 * - 猶予（acceptWindowMs）のうち → `wait`
 * - 送り直しの回数が残っている → 入力欄に文が残っていれば `enter`（Enter だけ）、無ければ `line`（文と Enter）
 * - 使い切ってさらに猶予を過ぎ、画面も猶予のあいだ変わっていない → 黙って待たず `restart`
 *   （再起動の上限なら `fail`）。画面が動いているなら、busy の見落としで実は動いている
 *   かもしれないので殺さずに待つ（そのあとは `evaluate` の `tIdleMs` が見る）
 * 人間を待っているあいだは呼ばない（runner が paused のときは見ない）。
 * @param {object} s
 * @param {number} s.sinceSendMs 直近の送信からの経過
 * @param {number} s.attempts これまでの送信回数
 * @param {number} s.maxAttempts 送信の上限
 * @param {number} s.acceptWindowMs 受理を待つ猶予
 * @param {number} [s.idleMs] 画面が最後に変わってからの経過（無ければ sinceSendMs とみなす）
 * @param {string} s.screen いまの画面
 * @param {string} s.text 送った文
 * @param {number} [s.restarts] これまでの再起動の回数
 * @param {number} [s.maxRestarts] 再起動の上限
 * @returns {{action:('wait'|'enter'|'line'|'restart'|'fail'), reason:string}}
 */
function planResend(s) {
    if (s.sinceSendMs <= s.acceptWindowMs) return { action: 'wait', reason: 'within accept window' };
    if (s.attempts < s.maxAttempts) {
        return promptStillInInput(s.screen, s.text)
            ? { action: 'enter', reason: 'prompt is still in the input' }
            : { action: 'line', reason: 'input is empty' };
    }
    const idleMs = typeof s.idleMs === 'number' ? s.idleMs : s.sinceSendMs;
    if (idleMs <= s.acceptWindowMs) return { action: 'wait', reason: 'screen is still changing' };
    const reason = `command not accepted after ${s.attempts} sends`;
    return (s.restarts || 0) < (s.maxRestarts || 0)
        ? { action: 'restart', reason }
        : { action: 'fail', reason: `${reason}; restart limit reached` };
}

const DEFAULT_WATCHDOG = {
    // worker（claude TUI）の起動は環境負荷が高いと 60s を超えることがあるため 150s。
    // 起動失敗の検知が遅れるコストより、生きている起動を誤 kill するコストの方が高い。
    tReadyMs: 150_000,
    // claude の思考/実行は数分に及ぶ。busy 検知（runner の BUSY_RE）が主防御で、
    // これは pane が完全停止した場合の保険なので長め（10 分）にする。
    tIdleMs: 600_000,
    tMaxMs: DEFAULT_RUN_MAX_MS,
    // soft-limit（協調的チェックポイント・EPIC #906・#911）: tMaxMs より前に worker へ
    // checkpoint 信号を送る。既定は DEFAULT_CHECKPOINT_SOFT_LIMIT_MS と同値（52分）。
    // どちらも settings.json の `watchdog` で変えられる（watchdogFromSettings）。
    tSoftMs: DEFAULT_CHECKPOINT_SOFT_LIMIT_MS,
    // 対話プロンプト（許可/確認/選択ダイアログ）が pane に出て人間入力待ちになったら、
    // これだけ経過した時点で待たずに HITL へ落とす（auto mode でも soft_deny 等で稀に
    // プロンプトが出うるが、worker は非対話なので即中断して人間に渡す）。短めにする。
    tPromptMs: 6_000,
    maxRestarts: 2,
    pollMs: 3_000,
    // 送信後この時間内に受理（busy/結果）が確認できなければ再送（課題1: cold-start 不達）
    acceptWindowMs: 8_000,
    maxSendAttempts: 4,
};

// ---- 💤 later（「あとでやる」一覧の分離・#1190） ----
//
// 主目的はモニタ上の**一覧の分離だけ**。`💤 later` が付いていても dispatch・ゲート・merge 検知は
// 変えない（phaseForItem / isActionable はこのラベルを見ない）。人間が付与するラベルで、
// label healing（labelActions）は扱わない＝外さない・付け直さない。
//
// 下の「クライアント共有」関数はモニタ HTML（monitor.js）へ `fn.toString()` で埋め込み、
// ブラウザでも同じ実装を使う（判断ロジックの二重定義を避ける）。そのため**自己完結**
// （外側の定数・関数を参照しない）に保つこと。monitor.test.js が単独評価できることを検証する。

/** 「あとでやる」一覧へ分離する印のラベル（人間が付与・autopilot の処理は変えない） */
const LATER_LABEL = '💤 later';
/**
 * EPIC の様子を人間に見せる Project の列（段階と、何を待つか）（`.claude/rules/human-wait.md`）。フォローアップの EPIC を
 * 作るときに 1 回だけ書き、そのあとは読まない・直さない（人間とセッションのもの）。名前はここ 1 か所だけで決める。
 */
const EPIC_STAGE_FIELD = '段階';
const EPIC_STAGE_NOT_READY = '⏸ まだ設計できない';
/** モニターで話して作った EPIC（#6134）。いますぐ設計を始められるもの */
const EPIC_STAGE_DESIGN = '✏️ 設計の順番を決める';
const EPIC_WAIT_FIELD = 'EPIC なに待ち';

/**
 * item に 💤 later が付いているか（純粋関数）。
 * @param {object} item { labels }
 * @returns {boolean}
 */
function hasLaterLabel(item) {
    return Boolean(item) && Array.isArray(item.labels) && item.labels.includes(LATER_LABEL);
}

/**
 * 💤 later を目的の状態にするためのラベル差分（純粋関数）。既に目的の状態なら空差分 =
 * **書き込まない**（`POST /later` の冪等性。github-api.md §4「書き込みは差分時のみ」）。
 * @param {string[]} currentLabels 現在のラベル名
 * @param {boolean} later 目的の状態（true=付与 / false=除去）
 * @returns {{add: string[], remove: string[]}}
 */
function laterLabelDiff(currentLabels, later) {
    const has = (currentLabels || []).includes(LATER_LABEL);
    if (later && !has) return { add: [LATER_LABEL], remove: [] };
    if (!later && has) return { add: [], remove: [LATER_LABEL] };
    return { add: [], remove: [] };
}

/**
 * ラベル配列の 💤 later を目的の状態に置き換えたコピーを返す（純粋関数）。
 * `POST /later` 成功後に board / items キャッシュの labels を書き換えるのに使う
 * （ボード再取得＝GraphQL は撃たない）。
 * @param {string[]} labels
 * @param {boolean} later
 * @returns {string[]}
 */
function withLaterLabel(labels, later) {
    const rest = (labels || []).filter((l) => l !== LATER_LABEL);
    return later ? [...rest, LATER_LABEL] : rest;
}

/**
 * 💤 あとで / ↩ 今やる ボタンを出してよい行か（クライアント共有・自己完結）。
 * 終端 Status（Close / Done）には出さない。TERMINAL_STATUSES と同じ集合を内側に持つ
 * （埋め込みのため外側参照不可。一致は later.test.js で担保）。
 * @param {object} item { status }
 * @returns {boolean}
 */
function canToggleLater(item) {
    return Boolean(item) && !['Close', 'Done'].includes(item.status);
}

/**
 * 画面上の「あとでやる」状態（クライアント共有・自己完結）。保留中（楽観的更新中・
 * 確定待ち）の変更がある Issue は pending の目標状態を優先し、ボード再取得の古い labels で
 * 行が一瞬元に戻らないようにする。
 * @param {object} item board item（`later` boolean を持つ）
 * @param {object} [pending] laterPendingReducer の状態 { [issue]: {desired, ...} }
 * @returns {boolean}
 */
function effectiveLater(item, pending) {
    const p = pending && item ? pending[item.issue] : null;
    if (p) return Boolean(p.desired);
    return Boolean(item && item.later);
}

/**
 * ボード item を [通常] / [あとでやる] に振り分け、タブの件数・⚠ バッジ（あとでやる内の
 * 実行中 / 人間の番）を集計する（クライアント共有・自己完結）。
 * @param {object[]} items board item
 * @param {object} [pending] laterPendingReducer の状態
 * @param {number[]} [runningIssues] 実行中 issue 番号
 * @returns {{normal: object[], later: object[], laterRunning: number, laterHitl: number}}
 */
function splitLaterBoard(items, pending, runningIssues) {
    const running = new Set(runningIssues || []);
    const normal = [];
    const later = [];
    let laterRunning = 0;
    let laterHitl = 0;
    for (const it of items || []) {
        const p = pending && it ? pending[it.issue] : null;
        const isLater = p ? Boolean(p.desired) : Boolean(it && it.later);
        if (!isLater) { normal.push(it); continue; }
        later.push(it);
        if (running.has(it.issue)) laterRunning += 1;
        else if (it.hitl) laterHitl += 1;
    }
    return { normal, later, laterRunning, laterHitl };
}

/**
 * 俯瞰ボードのタイトル行に出す PR を振り分ける（クライアント共有・自己完結・純粋・#1212）。
 * レビュー待ちで見たいのは open の PR なので、それだけを Issue 番号の右にインラインで並べ、
 * merged / closed（未 merge）が 1 つでもあれば ▼ メニューに**全 PR**（open 含む）をまとめる。
 * draft は open として扱う（作業中でも見に行く対象）。順序は入力（`prs`）のまま。
 * @param {Array<{number:number, state:string, isDraft:boolean}>} [prs] board item の prs
 * @returns {{inline: object[], menu: object[], hasMenu: boolean}} menu の各要素は
 *   PR に `kind`（'open' | 'draft' | 'merged' | 'closed'）を足したコピー
 */
function splitPrsForTitle(prs) {
    const kindOf = (p) => {
        if (p.state === 'MERGED') return 'merged';
        if (p.state === 'CLOSED') return 'closed';
        return p.isDraft ? 'draft' : 'open';
    };
    const list = (prs || []).filter(Boolean);
    const inline = list.filter((p) => p.state !== 'MERGED' && p.state !== 'CLOSED');
    const hasMenu = inline.length < list.length;
    const menu = hasMenu ? list.map((p) => Object.assign({}, p, { kind: kindOf(p) })) : [];
    return { inline, menu, hasMenu };
}

/**
 * 俯瞰ボードの 📋 でコピーする文字列を組み立てる（クライアント共有・純粋・#1213）。
 * 1 行目は `#Issue PR#… タイトル`、続けて Issue と PR の URL を 1 行ずつ。PR は画面に
 * インラインで並ぶ open のものだけ（`splitPrsForTitle` の `inline` と同じ集合）にして、
 * 共有・引き継ぎ先が「いま見るべき PR」だけを受け取れるようにする。タイトルは省略しない。
 * モニタへ `toString` で埋め込むので、`splitPrsForTitle` と一緒に置けば自己完結する。
 * @param {{issue:number, title?:string, prs?:object[]}} item board item
 * @param {string} repoUrl `https://github.com/<owner>/<repo>`
 * @returns {string} 改行区切りのコピー文字列
 */
function issueCopyText(item, repoUrl) {
    const inline = splitPrsForTitle(item.prs).inline;
    const head = ['#' + item.issue].concat(inline.map((p) => 'PR#' + p.number));
    if (item.title) head.push(item.title);
    const urls = [repoUrl + '/issues/' + item.issue].concat(inline.map((p) => repoUrl + '/pull/' + p.number));
    return [head.join(' ')].concat(urls).join('\n');
}

/**
 * 「あとで / 今やる」の楽観的更新・連打対策の状態遷移（クライアント共有・自己完結・純粋）。
 * 状態は `{ [issue]: { desired, confirmed, seq, inFlight, error } }`（保留中の Issue だけ持つ）。
 *
 * - `request` {issue, later, current, seq}: クリック。desired を即時に目標へ（楽観的更新）。
 *   `confirmed` は最初の request 時点の画面状態（= 最後に確定した状態）を引き継ぐ。
 * - `success` {issue, seq, later}: サーバー応答。`later` はサーバーが最終的に収束させた状態
 *   （畳み込み後）。confirmed を更新。**最新 seq の応答だけ**が desired を確定させる
 *   （古い応答で後続の意図を巻き戻さない＝最後の意図が勝つ）。
 * - `failure` {issue, seq, error}: 最新 seq の失敗だけ「最後に確定した状態」へ巻き戻す。
 *   古い seq の失敗は無視（後続リクエストの結果まで巻き戻さない）。
 * - `board` {items}: ボード再取得。送信中でなく、ボードが desired に追いついた Issue の
 *   保留を解除する（それまでは pending を優先表示し、古いキャッシュで行が戻らない）。
 *   ボードから消えた Issue（終端化等）の非送信中保留も捨てる。**失敗で巻き戻した保留も捨てる**:
 *   失敗時の実ラベルは不確定（応答だけ落ちて書き込みは成功した・別タブの畳み込みで途中まで
 *   適用された等）なので、以後は daemon のキャッシュ＝ボードを真実とする（巻き戻した desired と
 *   実ラベルが食い違ったまま保留が残り続けるのを防ぐ）。
 * @param {object} pending 現在の状態（破壊しない）
 * @param {object} action
 * @returns {object} 新しい状態
 */
function laterPendingReducer(pending, action) {
    const cur = pending || {};
    const next = { ...cur };
    const a = action || {};
    const e = cur[a.issue];
    if (a.type === 'request') {
        next[a.issue] = {
            desired: Boolean(a.later),
            confirmed: e ? e.confirmed : Boolean(a.current),
            seq: a.seq,
            inFlight: true,
            error: null,
        };
        return next;
    }
    if (a.type === 'success') {
        if (!e) return cur;
        const confirmed = Boolean(a.later);
        if (a.seq !== e.seq) { next[a.issue] = { ...e, confirmed }; return next; }
        next[a.issue] = { ...e, desired: confirmed, confirmed, inFlight: false, error: null };
        return next;
    }
    if (a.type === 'failure') {
        if (!e || a.seq !== e.seq) return cur;
        next[a.issue] = { ...e, desired: e.confirmed, inFlight: false, error: a.error || 'failed' };
        return next;
    }
    if (a.type === 'board') {
        const byIssue = {};
        for (const it of a.items || []) if (it) byIssue[it.issue] = it;
        for (const key of Object.keys(cur)) {
            const p = cur[key];
            if (p.inFlight) continue;
            const it = byIssue[key];
            if (!it || p.error || Boolean(it.later) === Boolean(p.desired)) delete next[key];
        }
        return next;
    }
    return cur;
}

// ---- モニターで答える（ui-policy §8 の U1・U2）----
//
// worker は signal=hitl の結果に `questions` を書ける（contract.js の validateQuestions）。daemon は
// 質問を Issue にマーカー付きで書き、モニターに出す。人間がモニターで「答えて先へ進める」を押すと、
// daemon が答えを Issue にマーカー付きで書き、🙋 を外し、次に worker を起こすときに答えを渡す。
// 「メモだけ保存」は daemon のローカルに置くだけ（GitHub に書かない・🙋 も外さない）。
// ここは判定と本文の組み立てだけ（I/O は project.js と monitor-answers.js）。

/** 人間がモニターで書くメモの上限（GitHub に書くときもこの長さまで） */
const MAX_MONITOR_NOTE = 2000;

/**
 * 質問のまとめコメントのマーカー。round は同じ Issue で何回目の質問か（1 から）。
 * @param {number} issue
 * @param {number} round
 * @returns {string}
 */
function monitorQuestionsMarker(issue, round) {
    return `<!-- autopilot-monitor-questions issue=${issue} round=${round} -->`;
}

/**
 * 答えのコメントのマーカー（質問 1 つに 1 コメント）。round を入れるのは、次の回の質問が同じ ID
 * （q1 など）を使っても前の答えのコメントを上書きしないため。
 * @param {number} issue
 * @param {number} round
 * @param {string} q 質問 ID
 * @returns {string}
 */
function monitorAnswerMarker(issue, round, q) {
    return `<!-- autopilot-monitor-answer issue=${issue} round=${round} q=${q} -->`;
}

/**
 * コメント一覧から、その Issue の質問のまとめコメントを round の昇順で返す（純粋関数）。
 * @param {Array<{id:*, body:string}>} comments
 * @param {number} issue
 * @returns {Array<{id:*, body:string, round:number}>}
 */
function findMonitorQuestionsComments(comments, issue) {
    const re = new RegExp(`<!-- autopilot-monitor-questions issue=${Number(issue)} round=(\\d+) -->`);
    const out = [];
    for (const c of comments || []) {
        const m = c && typeof c.body === 'string' && c.body.match(re);
        if (m) out.push({ ...c, round: Number(m[1]) });
    }
    return out.sort((a, b) => a.round - b.round);
}

/**
 * 質問のまとめコメントの本文（純粋関数）。worker が書いた文字列は GitHub に出す前に
 * {@link sanitizeForSurface} を通す。
 * @param {number} issue
 * @param {number} round
 * @param {object[]} questions 検証済みの questions
 * @param {object} [opts] { phase, reason }
 * @returns {string}
 */
function renderMonitorQuestionsComment(issue, round, questions, opts = {}) {
    const qs = questions || [];
    if (opts.assist) return renderAssistComment(issue, round, qs, opts);
    const lines = [
        monitorQuestionsMarker(issue, round),
        `**🙋 autopilot からの質問**（${sanitizeForSurface(opts.phase || '', 40) || '-'}・${qs.length} 問）`,
        '',
        'モニターの「答える」で選んで答えられます。GitHub で答えるときは、コメントを書いてから 🙋 を外してください。',
    ];
    if (opts.reason) lines.push('', `理由: ${sanitizeForSurface(opts.reason)}`);
    for (const q of qs) {
        lines.push('', `### ${q.id}. ${sanitizeForSurface(q.text)}`);
        for (const o of q.options || []) {
            const desc = o.desc ? ` — ${sanitizeForSurface(o.desc, 300)}` : '';
            const rec = q.recommended === o.key ? ' **（おすすめ）**' : '';
            // 選ぶと daemon が本文に確かめ直す日を書き、Icebox に置く（#4299）
            const recheck = o.recheck && o.recheck.days ? `（🔁 選ぶと Icebox に置き、${Number(o.recheck.days)} 日後に AI が確かめ直す）` : '';
            lines.push(`- \`${o.key}\` ${sanitizeForSurface(o.label, 200)}${desc}${recheck}${rec}`);
        }
        // AI の評価（#5319）。人間が根拠を見て決められるように、選択肢のすぐ下に出す
        const evaluation = evaluationLines(q);
        if (evaluation.length) lines.push('', '**AI の評価**', '', ...evaluation.map((l) => sanitizeForSurface(l, MAX_EVALUATION_LINE)));
    }
    return [lines[0], ...lines.slice(1).map(escapeMarkers)].join('\n');
}

/** 頼み（assist）を質問の置き場に載せるときの質問 ID（#3821） */
const ASSIST_QUESTION_ID = 'assist';

/** 頼みの種類の名前（Issue のコメント・モニター・答えのファイルで同じ言い方にする） */
const ASSIST_KIND_LABELS = { human: '人間の手が要る', session: 'セッションで一緒に', host: 'ホストに頼む' };

/**
 * ホストから見た共有の checkout の置き場（`.claude/rules/host-handoff.md`）。人間の環境のパスは書かず、
 * `path/to/` のまま出して人間が読みかえる（monitor-assist.js の hostHandoffText も同じ書き方）。
 */
const HOST_CHECKOUT_PREFIX = 'path/to/smalruby3-editor/';

/**
 * worker の頼み（結果の `assist`）を、質問の置き場に載せる 1 問の質問にする（純粋関数・#3821）。
 * 状態を増やさず、「済んだ」「AI のおすすめで進めて」をいまの答えの道（POST /answer → 🙋 を外す →
 * 次の worker に AUTOPILOT_ANSWERS_FILE）でそのまま通すため。推奨は付けない（人間が済ませる前に
 * 「AI の推奨で進める」で進まないように）。
 * @param {object} assist 検証済みの assist
 * @returns {object[]} questions
 */
function assistToQuestions(assist) {
    const a = assist || {};
    const options = [{
        key: 'done',
        label: a.kind === 'session' ? 'セッションで済ませた'
            : a.kind === 'host' ? 'ホストで済んだ（RESULT.md を書いた）' : '済んだ（人間が済ませた）',
        ...(a.doneSay ? { desc: a.doneSay } : {}),
    }];
    if (a.fallback) options.push({ key: 'fallback', label: 'AI のおすすめで進めて', desc: a.fallback });
    return [{ id: ASSIST_QUESTION_ID, text: a.what || '', options }];
}

/**
 * 頼みのまとめコメントの本文（純粋関数・#3821）。マーカーは質問と同じ（round の数え方と冪等をそろえる）。
 * worker が書いた文字列は {@link sanitizeForSurface} を通す。
 * @param {number} issue
 * @param {number} round
 * @param {object[]} qs {@link assistToQuestions} の結果
 * @param {object} opts { phase, reason, assist }
 * @returns {string}
 */
function renderAssistComment(issue, round, qs, opts) {
    const a = opts.assist;
    const s = (t, n) => sanitizeForSurface(t || '', n);
    const kind = ASSIST_KIND_LABELS[a.kind] || a.kind;
    const est = a.estimateMin ? `・約 ${a.estimateMin} 分` : '';
    const host = a.kind === 'host';
    const lines = [
        monitorQuestionsMarker(issue, round),
        host ? `**🖥 autopilot からホストへの頼み**（${s(opts.phase, 40) || '-'}・${kind}${est}）`
            : `**🤝 autopilot から手伝いの頼み**（${s(opts.phase, 40) || '-'}・${kind}${est}）`,
        '',
        a.kind === 'session'
            ? 'モニターの「セッションで一緒にやる」で引き継ぎの文をコピーし、Claude のセッションに貼ってください。セッションの AI が済ませたら、Issue を Sprint Backlog・🙋 なしに戻します。'
            : host
                ? 'コンテナだけではやらないほうがよい作業を、ホストの Claude に頼みます。モニターの「🖥 ホストですること」の手順で、貼る 1 行をコピーし、ホスト用の clone の Claude に貼ってください（`.claude/rules/host-handoff.md`）。ホストの Claude が RESULT.md を書いたら、モニターの「済んだ」で worker が結果を確かめて続けます。それまでこの Issue は止まります。'
                : 'モニターの「済んだ」で、worker が続きから進めます。GitHub で済ませたときは、済んだことをコメントしてから 🙋 を外してください。',
        '',
        `頼み: ${s(a.what)}`,
    ];
    if (opts.reason) lines.push(`理由: ${s(opts.reason)}`);
    if (host) {
        // sha256 はこのコメント（Bot だけが書き、書き換えると履歴が残る）が正。ホストの Claude は指示書と照らし、
        // 一致しても、手順を行う前に指示書の全文と行うコマンドの一覧を人間に見せて承認を得る（#4239 の q2）
        lines.push('', `指示書: \`${HOST_CHECKOUT_PREFIX}${s(a.instructions, 200)}\``, `sha256: \`${s(a.sha256, 64)}\``, '',
            'ホストの Claude は、sha256 がこのコメントの値と一致しなければ何もせずに止まり、一致しても、行う前に指示書の全文と行うコマンドの一覧を人間に見せて承認を得ます。'
            + '終わったら同じディレクトリに RESULT.md を書きます。RESULT.md はコンテナから読めるので、秘密の値・本番のデータ・個人情報（報告の本文・生徒の名前や作品など）を写さず、'
            + '件数・成否・作った Issue の番号のような要約だけを書きます。');
    }
    if (a.aheadDone) lines.push(`先に進めたこと: ${s(a.aheadDone)}`);
    if (Array.isArray(a.steps) && a.steps.length) {
        lines.push('', '### してほしいこと');
        a.steps.forEach((t, i) => lines.push(`${i + 1}. ${s(t, 300)}`));
    }
    if (a.verify) lines.push('', `確かめ方: ${s(a.verify)}`);
    if (a.doneSay) lines.push(`済んだら: ${s(a.doneSay)}`);
    for (const q of qs) {
        lines.push('', `### ${q.id}. 答え方`);
        for (const o of q.options || []) {
            const desc = o.desc ? ` — ${s(o.desc, 300)}` : '';
            lines.push(`- \`${o.key}\` ${s(o.label, 200)}${desc}`);
        }
    }
    return [lines[0], ...lines.slice(1).map(escapeMarkers)].join('\n');
}

/**
 * 質問を Issue に書く計画（純粋関数・冪等）。いちばん新しい質問のコメントと同じ内容なら書かない
 * （同じ結果を 2 回処理しても重複しない）。違えば round を 1 つ進めて新しく書く。
 * 同じ文でも、その round にもう答えがあるか、`opts.minRound` より前の round なら、聞き直しなので新しい round にする
 * （画面は、質問が替わったかを文でなく round で見分ける・#6129・D20）。
 * @param {Array<{id:*, body:string}>} comments その Issue のコメント一覧
 * @param {number} issue
 * @param {object[]} questions
 * @param {object} [opts] { phase, reason, minRound }
 * @returns {{action:'post'|'skip', round:number, body:string}}
 */
function planMonitorQuestionsComment(comments, issue, questions, opts = {}) {
    const found = findMonitorQuestionsComments(comments, issue);
    const last = found.length ? found[found.length - 1] : null;
    const minRound = opts.minRound || 1;
    const answerHead = last ? `<!-- autopilot-monitor-answer issue=${Number(issue)} round=${last.round} ` : '';
    const answered = Boolean(last) && (comments || []).some((c) => c && typeof c.body === 'string' && c.body.startsWith(answerHead));
    if (last && !answered && last.round >= minRound) {
        const same = renderMonitorQuestionsComment(issue, last.round, questions, opts);
        if (last.body === same) return { action: 'skip', round: last.round, body: same };
    }
    const round = Math.max(last ? last.round + 1 : 1, minRound);
    return { action: 'post', round, body: renderMonitorQuestionsComment(issue, round, questions, opts) };
}

// ---- 答えの無い質問がある Issue に着手しない（#4410）----
//
// リリース確認の worker が作った相談の子は、`bin/autopilot-ask` で質問を出しても 🙋 が付かず、daemon が
// ふつうの子として着手して、答えを待たずに実装まで進んだ。どの道（release-check・decompose・review の
// follow-up・人間）で作られた Issue でも止まるよう、Issue に手をつける段を始める前に daemon が確かめる。

/** 確かめる段（Issue に手をつける段）。ほかの段は 🙋 の解除（人間の合図）から始まるので確かめない */
const QUESTIONS_HOLD_PHASES = new Set(['triage', 'implement', 'decompose']);

/**
 * 確かめる Status（🙋 の解除ではなく、Status だけで着手する形）。Blocked・In Progress（Triaging・Decomposing・
 * Awaiting Continuation）から来る段は、人間が 🙋 を外したこと（答えた・答えずに進める）が合図なので確かめない。
 * また、そこは面の同期（PR_SYNC_STATUSES）の対象で、止めて付けた 🙋 を同じ tick の古い item が外してしまい、
 * その「外した記録」で次の tick に進んでしまう（#4410 のレビュー）。
 */
const QUESTIONS_HOLD_STATUSES = new Set(['New Item', 'Sprint Backlog']);

/**
 * 答えの無い質問を確かめる item か（純粋関数・#4410）。段が {@link QUESTIONS_HOLD_PHASES} で、
 * Status が {@link QUESTIONS_HOLD_STATUSES}（空は New Item）のときだけ。
 * @param {{phase?:string, status?:string}|null} item
 * @returns {boolean}
 */
function needsPendingQuestionsCheck(item) {
    if (!item || !QUESTIONS_HOLD_PHASES.has(item.phase)) return false;
    return QUESTIONS_HOLD_STATUSES.has(item.status || 'New Item');
}

/**
 * 答えを待つために止めたときの説明コメントのマーカー（round ごとに 1 つ・#4410）。
 * @param {number} issue
 * @param {number} round
 * @returns {string}
 */
function questionsHoldMarker(issue, round) {
    return `<!-- autopilot-questions-hold issue=${issue} round=${round} -->`;
}

/**
 * まだ答えの無い質問（いちばん新しい round）を返す（純粋関数・#4410）。目印は Bot が書いたものだけを信じる。
 * 次のどれかがあれば答えたとみなして null を返す:
 * - その round の答えのコメント（モニターの「答えて先へ進める」で daemon が Bot で書く）
 * - 質問より後の、Bot でない人（信用する書き手）のコメント（GitHub で答えた・質問のコメントの案内どおり）
 * 前後は時刻で比べ、時刻が無いものは一覧の順（GitHub は古い順に返す）で比べる。
 * @param {Array<{id:*, body:string, user?:object, createdAt?:string}>} comments 信用する書き手のコメント（listIssueComments）
 * @param {number} issue
 * @returns {{round:number, at:(number|null), id:*}|null}
 */
function pendingMonitorQuestions(comments, issue) {
    const list = Array.isArray(comments) ? comments : [];
    const re = new RegExp(`<!-- autopilot-monitor-questions issue=${Number(issue)} round=(\\d+) -->`);
    let latest = null;
    list.forEach((c, index) => {
        if (!isAutopilotMarkerComment(c)) return;
        const m = typeof c.body === 'string' && c.body.match(re);
        if (m && (!latest || Number(m[1]) >= latest.round)) latest = { round: Number(m[1]), index, at: toMs(c.createdAt) || null, id: c.id };
    });
    if (!latest) return null;
    const answerPrefix = `<!-- autopilot-monitor-answer issue=${Number(issue)} round=${latest.round} q=`;
    const after = (c, index) => {
        const at = toMs(c.createdAt);
        return latest.at && at ? at > latest.at : index > latest.index;
    };
    const answered = list.some((c, index) => {
        if (!c) return false;
        if (isAutopilotMarkerComment(c)) return String(c.body || '').includes(answerPrefix);
        return Boolean(c.user) && !isBotUser(c.user) && after(c, index);
    });
    return answered ? null : { round: latest.round, at: latest.at, id: latest.id };
}

/**
 * 答えの無い質問がある Issue を止めるかの計画（純粋関数・#4410）。
 * 質問より後に Issue の 🙋 が外れていれば、人間が答えずに進めると決めたので止めない（出口を残す・I1。
 * 止めたあとに人間が 🙋 を外したときもここで進む）。止めるときは Status を変えず 🙋 だけを付け、
 * 説明を round ごとに 1 度だけ書く（同じ round の Bot の目印があれば body は null）。
 * @param {object|null} pending {@link pendingMonitorQuestions} の結果
 * @param {Array<{at:number}>} unlabels Issue の 🙋 を外した記録（normalizeHitlUnlabels）
 * @param {Array<{body:string, user?:object}>} comments
 * @param {number} issue
 * @returns {{action:'ok'}|{action:'hold', round:number, body:(string|null)}}
 */
function questionsHoldPlan(pending, unlabels, comments, issue) {
    if (!pending) return { action: 'ok' };
    if (pending.at && (unlabels || []).some((u) => u && Number(u.at) > pending.at)) return { action: 'ok' };
    const marker = questionsHoldMarker(issue, pending.round);
    const written = (comments || []).some((c) => isAutopilotMarkerComment(c) && String(c.body || '').includes(marker));
    const body = written ? null : [
        marker,
        `🤖 autopilot: この Issue には、まだ答えの無い質問（round ${pending.round}）があるので、着手せずに 🙋 で人間の番にしました。`,
        '',
        '**人間の対応**: モニターの「答える」で答えるか、GitHub で答えのコメントを書いてから `🙋 HITL` を外してください。'
            + '答えずに AI のおすすめで進めてよいときは、`🙋 HITL` を外すだけで着手します。',
    ].join('\n');
    return { action: 'hold', round: pending.round, body };
}

/** 質問の理由の上限（GitHub のコメントに出すときは sanitizeForSurface がさらに切る） */
const MAX_ASK_REASON = 2000;

/**
 * `bin/autopilot-ask` の入力（JSON ファイルの中身）を検証して形をそろえる（純粋関数・#2565）。
 * 形は worker の結果と同じ: `{questions:[{id, text, options:[{key, label, desc?}], recommended?}], reason?, phase?}`
 * （配列だけを渡したら questions とみなす）。質問の形の検証は contract.js の questionListErrors（worker と同じ 1 か所）。
 * 質問ごとに相談の評価 `evaluation`（作業の頼みなら `request`）も要る（consultation.js・#5319）。
 * phase は質問のまとめコメントの見出しに出る名前（既定 `session` = セッションの AI か人間が書いた質問）。
 * @param {*} input
 * @returns {{ok:boolean, errors:string[], questions?:object[], reason?:string|null, phase?:string}}
 */
function normalizeAskInput(input) {
    const obj = Array.isArray(input) ? { questions: input } : input;
    if (!obj || typeof obj !== 'object') return { ok: false, errors: ['input must be an object with questions'] };
    const errors = questionListErrors(obj.questions);
    // 形が正しければ、相談の評価がそろっているかも見る（評価の無い相談を人間に出さない・#5319）
    if (!errors.length) errors.push(...questionEvaluationErrors(obj.questions));
    if (obj.reason != null && (typeof obj.reason !== 'string' || obj.reason.length > MAX_ASK_REASON)) {
        errors.push(`reason must be a string (max ${MAX_ASK_REASON})`);
    }
    if (obj.phase != null && (typeof obj.phase !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(obj.phase))) {
        errors.push('phase must match /^[A-Za-z0-9_-]{1,32}$/');
    }
    if (errors.length) return { ok: false, errors };
    return { ok: true, errors: [], questions: obj.questions, reason: obj.reason || null, phase: obj.phase || 'session' };
}

/**
 * `POST /questions`（`bin/autopilot-ask` が Issue に書いた質問を daemon の置き場に載せる・#2565）の body を
 * 検証する（純粋関数）。body: `{issue, round, questions, phase?, reason?, replace?}`。
 * replace は `true` のときだけ立てる（`bin/autopilot-ask --replace`・#2603）。
 * @param {object} body
 * @returns {{ok:boolean, error?:string, issue?:number, round?:number, questions?:object[], phase?:string, reason?:string|null,
 *   replace?:boolean}}
 */
function normalizeQuestionsRegistration(body) {
    if (!body || typeof body !== 'object') return { ok: false, error: 'body must be an object' };
    const issue = Number(body.issue);
    if (!Number.isInteger(issue) || issue <= 0) return { ok: false, error: 'issue (positive integer) required' };
    if (!Number.isInteger(body.round) || body.round <= 0) return { ok: false, error: 'round (positive integer) required' };
    const n = normalizeAskInput({ questions: body.questions, reason: body.reason, phase: body.phase });
    if (!n.ok) return { ok: false, error: n.errors.join('; ') };
    return {
        ok: true, issue, round: body.round, questions: n.questions, phase: n.phase, reason: n.reason,
        replace: body.replace === true,
    };
}

/**
 * 質問を置き場に載せるかの計画（純粋関数・冪等・#2565）。同じ round の同じ質問がもう載っていれば、
 * 人間の「メモだけ保存」を消さないよう置き直さない（keep）。答えた（answered）同じ round も開き直さない。
 * worker が動いている Issue は受けない（worker の結果の質問と競うため）。
 * 答えたがまだ worker に渡していない（answered で take 前の）質問も置き換えない。置き換えると答えが置き場から
 * 消え、worker に答えのファイルが渡らない（#2568）。道具は 409 で止まり、worker が受け取ったあとに流し直す。
 * ただし worker が来ない Issue（セッションが進めている・人間の作業・閉じた）ではずっと 409 になるので、
 * 質問を出す側が `reg.replace`（`--replace`）で明示したときだけ置き換える（#2603）。
 * 前に置いて、もう片づいた round（GitHub で答えた・答えずに 🙋 を外した）は使い回さない。前の質問への答えを、聞き直した質問に
 * 当てないため、使ってよい round（minRound）を返して、コメントから書き直してもらう（#6129・D20）。
 * @param {object|null} entry 置き場の 1 件
 * @param {object} reg {@link normalizeQuestionsRegistration} の結果
 * @param {{running:boolean, lastRound?:number}} opts lastRound: この Issue で置いた、いちばん新しい round
 * @returns {{ok:boolean, status:number, action?:'set'|'keep', error?:string, minRound?:number, notNow?:boolean}}
 */
function planQuestionsRegistration(entry, reg, opts = {}) {
    // worker が走っているあいだは待てば通る「いまはできない」の断り（失敗の一覧に載せない・#3026）
    if (opts.running) return { ok: false, status: 409, error: 'worker is running', notNow: true };
    if (entry && entry.round === reg.round
        && JSON.stringify(entry.questions) === JSON.stringify(reg.questions)) {
        return { ok: true, status: 200, action: 'keep' };
    }
    if (entry && entry.status === 'answered' && !reg.replace) {
        return { ok: false, status: 409, error: 'answers not yet delivered' };
    }
    if (!entry && reg.round <= (opts.lastRound || 0)) {
        return { ok: false, status: 409, error: 'this round is already over', minRound: opts.lastRound + 1, notNow: true };
    }
    return { ok: true, status: 200, action: 'set' };
}

/** 失敗の記録に残す body の形の文の長さの上限（#3551） */
const REQUEST_SHAPE_MAX_CHARS = 300;
/** body の形をたどる深さの上限。深いところは `…` にする */
const REQUEST_SHAPE_MAX_DEPTH = 4;
/** 1 つのオブジェクトで並べるキーの数・配列で並べる要素の形の数の上限 */
const REQUEST_SHAPE_MAX_KEYS = 20;
/** 失敗の記録に残す User-Agent の頭の長さ */
const REQUEST_UA_MAX_CHARS = 60;

/**
 * 秘密を伏せてから、上限の長さで `…` を付けて切る（失敗の記録の短い手がかり用。{@link sanitizeForSurface} の
 * 切り詰めの案内の文は長いので付けない）。
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
function shortSurface(text, max) {
    const s = sanitizeForSurface(text, 100000);
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/**
 * JSON の値の「形」（キーの名前と値の型）。値そのものは入れない（#3551）。
 * @param {*} v
 * @param {number} depth
 * @returns {string}
 */
function valueShape(v, depth) {
    if (v === null) return 'null';
    if (Array.isArray(v)) {
        if (!v.length) return '[]';
        if (depth >= REQUEST_SHAPE_MAX_DEPTH) return '[…]';
        const kinds = [];
        for (const x of v) {
            const k = valueShape(x, depth + 1);
            if (!kinds.includes(k)) kinds.push(k);
            if (kinds.length >= REQUEST_SHAPE_MAX_KEYS) break;
        }
        return '[' + kinds.join('|') + ']';
    }
    if (typeof v === 'object') {
        const keys = Object.keys(v);
        if (!keys.length) return '{}';
        if (depth >= REQUEST_SHAPE_MAX_DEPTH) return '{…}';
        const parts = keys.slice(0, REQUEST_SHAPE_MAX_KEYS).map((k) => k.slice(0, 40) + ':' + valueShape(v[k], depth + 1));
        if (keys.length > REQUEST_SHAPE_MAX_KEYS) parts.push('…');
        return '{' + parts.join(', ') + '}';
    }
    return typeof v;
}

/**
 * 要求の本文の「形」を 1 行にする（純粋関数・#3551）。失敗した操作で何が送られたかを、値を残さずに調べられるようにする。
 * 例 `{issue:number, proceed:boolean, answers:[{id:string, key:string}]}`。配列は要素の形を `|` で並べる（同じ形は 1 つ）。
 * JSON でなければ `(not json, N bytes)`、空なら `(empty)`。キーの名前に秘密が入りうるので {@link sanitizeForSurface} を通す。
 * @param {string} raw 要求の本文
 * @returns {string}
 */
function requestBodyShape(raw) {
    const text = String(raw == null ? '' : raw);
    if (!text.trim()) return '(empty)';
    let v;
    try {
        v = JSON.parse(text);
    } catch {
        return `(not json, ${Buffer.byteLength(text, 'utf8')} bytes)`;
    }
    return shortSurface(valueShape(v, 0), REQUEST_SHAPE_MAX_CHARS);
}

/**
 * 失敗の記録に添える、要求の手がかり（純粋関数・#3551）。送られた body の形（値なし）・User-Agent の頭・
 * `?async=1` の有無。どこから送られた要求かを、あとから見分けるために使う。
 * 本文を写せなかった（上限を超えた・応答が本文を読む前に返った）のに `bodyBytes` があるときは、`(empty)` と
 * 取りちがえないよう `(not kept, N bytes)` にする。
 * @param {{body?:string, bodyBytes?:number, userAgent?:string, async?:boolean}} p
 * @returns {{shape:string, userAgent:string, async:boolean}}
 */
function failureRequestInfo({ body = '', bodyBytes = 0, userAgent = '', async = false } = {}) {
    const ua = String(userAgent || '').replace(/\s+/g, ' ').trim();
    const text = String(body == null ? '' : body);
    const bytes = Number(bodyBytes) > 0 ? Math.floor(Number(bodyBytes)) : 0;
    return {
        shape: !text && bytes ? `(not kept, ${bytes} bytes)` : requestBodyShape(text),
        userAgent: ua ? shortSurface(ua, REQUEST_UA_MAX_CHARS) : '',
        async: async === true,
    };
}

/**
 * `POST /answer` の body を検証して形をそろえる（純粋関数）。
 * body: `{issue, answers:[{q, key, note?}], proceed}`。key は選択肢の key。選択肢で答えず
 * メモだけで答えるときは key を省いて note を書く。`q` の代わりに質問の JSON と同じ `id` でも受ける（#3551）。
 * 画面は `round`（見ていた質問の回）・`id`（送る中身ごとの番号）と、答えごとの `at`（前に daemon が返した印）か
 * `age`（書いてからのミリ秒）も送る（#6129）。`at` か `age` があれば、空の答え（消した）も受ける。
 * @param {object} body
 * @returns {{ok:boolean, error?:string, issue?:number, answers?:object[], proceed?:boolean}}
 */
function normalizeMonitorAnswerBody(body) {
    if (!body || typeof body !== 'object') return { ok: false, error: 'body must be an object' };
    const issue = Number(body.issue);
    if (!Number.isInteger(issue) || issue <= 0) return { ok: false, error: 'issue (positive integer) required' };
    if (typeof body.proceed !== 'boolean') return { ok: false, error: 'proceed (boolean) required' };
    const raw = body.answers == null ? [] : body.answers;
    if (!Array.isArray(raw)) return { ok: false, error: 'answers must be an array' };
    if (body.round != null && !(Number.isInteger(body.round) && body.round > 0)) return { ok: false, error: 'round must be a positive integer' };
    if (body.id != null && !(typeof body.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(body.id))) return { ok: false, error: 'id must be 1-64 letters, digits or -' };
    const answers = [];
    for (const [i, a] of raw.entries()) {
        // 質問の JSON は `id`、答えは `q` と名前がちがう。画面の外から答えるときに取りちがえやすいので、
        // `q` の代わりの `id` も受ける。両方あって値がちがうときは、どちらのつもりか分からないので断る（#3551）
        const hasQ = a && typeof a === 'object' && a.q != null && a.q !== '';
        const hasId = a && typeof a === 'object' && a.id != null && a.id !== '';
        if (hasQ && hasId && a.q !== a.id) {
            return { ok: false, error: `answers[${i}]: q (${JSON.stringify(a.q)}) and id (${JSON.stringify(a.id)}) differ — 答えは {q: "<質問の id>", key: "<選択肢の key>"}` };
        }
        const q = hasQ ? a.q : (hasId ? a.id : null);
        if (typeof q !== 'string' || !q) {
            return { ok: false, error: `answers[${i}].q (string) required — 答えは {q: "<質問の id>", key: "<選択肢の key>"}` };
        }
        const key = a.key == null || a.key === '' ? null : a.key;
        if (key !== null && typeof key !== 'string') return { ok: false, error: `answers[${i}].key must be a string` };
        if (a.note != null && typeof a.note !== 'string') return { ok: false, error: `answers[${i}].note must be a string` };
        const note = a.note ? a.note.trim() : '';
        if (note.length > MAX_MONITOR_NOTE) return { ok: false, error: `answers[${i}].note is too long (max ${MAX_MONITOR_NOTE})` };
        const times = ['at', 'age'].filter((k) => a[k] != null);
        for (const k of times) if (!(Number.isFinite(a[k]) && a[k] >= 0)) return { ok: false, error: `answers[${i}].${k} must be a number >= 0` };
        if (key === null && !note && !times.length) return { ok: false, error: `answers[${i}]: key or note required` };
        answers.push({ q, key, note: note || null, ...(times.length ? { [times[0]]: a[times[0]] } : {}) });
    }
    return { ok: true, issue, answers, proceed: body.proceed, ...(body.round != null ? { round: body.round } : {}), ...(body.id != null ? { id: body.id } : {}) };
}

/**
 * 人間の答えを、いま出ている質問に当てる（純粋関数）。前に「メモだけ保存」した答え（drafts）に
 * 今回の答えを重ねる。proceed=true は全部の質問に答えがあるときだけ通す（「答えて先へ進める」で
 * 答えの抜けた質問を残さない）。
 * @param {object|null} entry 質問の置き場の 1 件 { questions, drafts, status }
 * @param {{answers:object[], proceed:boolean}} input {@link normalizeMonitorAnswerBody} の結果
 * @param {number} nowMs 答えた時刻
 *
 * 2 つの画面で違う書きかけをしたら、新しいほうを残す。先へ進めるときに、置き場のほうが新しくて中身が違えば、
 * 送らずに返す（`code: 'draft-changed'`・#6129・D27）。見ていた回（round）が違えば当てない（`new-round`・D20）。
 * @returns {{ok:boolean, status:number, error?:string, code?:string, drafts?:object, records?:object[]}}
 */
function planMonitorAnswer(entry, input, nowMs) {
    if (!entry || !Array.isArray(entry.questions)) return { ok: false, status: 404, error: 'no questions for this issue' };
    if (entry.status === 'answered') return { ok: false, status: 409, error: 'already answered', code: 'answered' };
    if (input.round && input.round !== entry.round) return { ok: false, status: 409, error: 'the questions have changed', code: 'new-round' };
    const byId = new Map(entry.questions.map((q) => [q.id, q]));
    const drafts = { ...(entry.drafts || {}) };
    let changed = false;
    for (const a of input.answers || []) {
        const q = byId.get(a.q);
        if (!q) return { ok: false, status: 400, error: `unknown question: ${a.q}` };
        if (a.key !== null && !(q.options || []).some((o) => o.key === a.key)) {
            return { ok: false, status: 400, error: `unknown option for ${a.q}: ${a.key}` };
        }
        const at = a.at != null ? a.at : Math.max(0, nowMs - (a.age || 0));
        const there = drafts[a.q];
        if (there && there.at > at) {
            if (!sameAnswer(there, a)) changed = true;
            continue;
        }
        drafts[a.q] = { key: a.key, note: a.note || null, at };
    }
    if (changed && input.proceed) return { ok: false, status: 409, error: 'the draft is newer on another screen', code: 'draft-changed', drafts };
    const records = entry.questions.filter((q) => !emptyAnswer(drafts[q.id])).map((q) => {
        const d = drafts[q.id];
        const opt = d.key === null ? null : (q.options || []).find((o) => o.key === d.key);
        return { q: q.id, key: d.key, label: opt ? opt.label : null, note: d.note || null, at: d.at };
    });
    if (input.proceed) {
        const missing = entry.questions.filter((q) => emptyAnswer(drafts[q.id])).map((q) => q.id);
        if (missing.length) return { ok: false, status: 400, error: `unanswered: ${missing.join(', ')}` };
    }
    return { ok: true, status: 200, drafts, records };
}

/**
 * 答えのコメントの本文（純粋関数）。人間のメモも GitHub に出すので {@link sanitizeForSurface} を通す。
 * 時刻は入れない（同じ答えなら同じ本文 = 書き直さない。時刻はコメント自体に残る）。
 * @param {number} issue
 * @param {number} round
 * @param {object} question { id, text }
 * @param {object} record { key, label, note }
 * @returns {string}
 */
function renderMonitorAnswerComment(issue, round, question, record) {
    const chosen = record.key === null
        ? '（選択肢からは選ばず、メモで答えた）'
        : `\`${record.key}\` ${sanitizeForSurface(record.label || '', 200)}`;
    const lines = [
        monitorAnswerMarker(issue, round, question.id),
        `**🙋 モニターでの答え**（質問 \`${question.id}\`）`,
        '',
        `> ${sanitizeForSurface(question.text).replace(/\n/g, '\n> ')}`,
        '',
        `- 選んだもの: ${chosen}`,
    ];
    if (record.note) lines.push(`- メモ: ${sanitizeForSurface(record.note, MAX_MONITOR_NOTE).replace(/\n/g, '\n  ')}`);
    return [lines[0], ...lines.slice(1).map(escapeMarkers)].join('\n');
}

/**
 * 答えのコメントを書く計画（純粋関数・冪等）。質問ごとに、同じマーカーのコメントがあって同じ本文なら
 * 書かない（skip）、違えば書き直す（patch）、無ければ書く（post）。同じ答えを二重に書かない。
 * @param {Array<{id:*, body:string}>} comments その Issue のコメント一覧
 * @param {number} issue
 * @param {object} entry { round, questions }
 * @param {object[]} records {@link planMonitorAnswer} の records
 * @returns {Array<{q:string, body:string, action:'post'|'patch'|'skip', keepId:*, deleteIds:Array<*>}>}
 */
function planMonitorAnswerComments(comments, issue, entry, records) {
    const byId = new Map((entry.questions || []).map((q) => [q.id, q]));
    return (records || []).filter((r) => byId.has(r.q)).map((r) => {
        const body = renderMonitorAnswerComment(issue, entry.round, byId.get(r.q), r);
        const plan = stickyUpsertPlan(selectMarkedComments(comments, [monitorAnswerMarker(issue, entry.round, r.q)]), body);
        return { q: r.q, body, ...plan };
    });
}

/**
 * 次に worker を起こすときに渡す答え（AUTOPILOT_ANSWERS_FILE の中身・純粋関数）。
 * 質問 ID・選んだ選択肢・メモを書く。worker が読む前提のローカルのファイルなので、メモは切り詰めない。
 * @param {number} issue
 * @param {object} entry { round, phase, questions, records }
 * @returns {string}
 */
function renderMonitorAnswersForPrompt(issue, entry) {
    const byId = new Map((entry.questions || []).map((q) => [q.id, q]));
    const lines = [
        `<!-- autopilot-monitor-answers issue=${issue} round=${entry.round} -->`,
        `# 人間の答え（#${issue}・${entry.phase || '-'} の質問・round ${entry.round}）`,
        '',
        '人間がモニターの「答えて先へ進める」で答えました（Issue にも同じ答えのコメントがあります）。',
        'この答えに従って続けてください。もう一度同じことを質問しないでください。',
    ];
    if (entry.assist) lines.push('', ...assistAnswerLines(entry));
    for (const r of entry.records || []) {
        const q = byId.get(r.q) || { text: '' };
        lines.push('', `## ${r.q}. ${q.text}`);
        lines.push(r.key === null ? '- 選んだもの: （選択肢からは選ばず、メモで答えた）' : `- 選んだもの: \`${r.key}\` ${r.label || ''}`);
        if (r.note) lines.push(`- メモ: ${r.note.replace(/\n/g, '\n  ')}`);
    }
    return `${lines.join('\n')}\n`;
}

/**
 * 頼み（assist）への答えを worker に伝える文（純粋関数・#3821）。
 * @param {object} entry { assist, records }
 * @returns {string[]}
 */
function assistAnswerLines(entry) {
    const a = entry.assist;
    const r = (entry.records || []).find((x) => x.q === ASSIST_QUESTION_ID) || {};
    const kind = ASSIST_KIND_LABELS[a.kind] || a.kind;
    // ホストへの頼み（#4239）の指示書は、共有の checkout（worktree の外）の notes/ にある。済んでも取り下げても消す
    const hostDir = a.kind === 'host' ? String(a.instructions || '').replace(/\/INSTRUCTIONS\.md$/, '') : '';
    const hostWhere = '共有の checkout は `dirname "$(git rev-parse --path-format=absolute --git-common-dir)"`';
    if (r.key === 'fallback') {
        const lines = [`頼み（${kind}）は取り下げになりました。頼まずに、AI のおすすめの案で進めてください: ${a.fallback || ''}`];
        if (hostDir) lines.push(`指示書を残さないよう、共有の checkout の ${hostDir}/ をディレクトリごと消してください（${hostWhere}）。`);
        return lines;
    }
    if (a.kind === 'host') {
        const dir = hostDir;
        return [`ホストの Claude が頼み（${kind}）を済ませました: ${a.what}`,
            `共有の checkout の ${dir}/RESULT.md を読み（${hostWhere}）、${a.verify ? `確かめ方（${a.verify}）と、` : ''}API などで確かめられるものを確かめてから続きを進めてください。`
            + 'RESULT.md が無い・頼んだことが済んでいないときは、続けずに人間へ返してください。',
            `確かめたら、指示書を残さないよう ${dir}/ をディレクトリごと消してください（.claude/rules/host-handoff.md の「流れ」の 4）。`];
    }
    return [`人間が頼み（${kind}）を済ませました: ${a.what}`,
        a.verify ? `確かめ方（${a.verify}）で、済んでいるかを先に確かめてから続きを進めてください。` : '済んでいるかを先に確かめてから続きを進めてください。'];
}

/**
 * モニター（GET /board・/status）に出す「各 Issue の質問」（純粋関数）。答え待ち（open）と、
 * 答えたがまだ worker を起こしていないもの（answered）を出す。古い順。
 * @param {object} entries issue 番号 → 質問の置き場の 1 件
 * @returns {object[]}
 */
function monitorQuestionsView(entries) {
    return Object.values(entries || {}).filter((e) => e && Array.isArray(e.questions)).map((e) => {
        const answers = e.status === 'answered' ? (e.records || []) : Object.entries(e.drafts || {}).map(([q, d]) => ({ q, ...d }));
        return {
            issue: e.issue, phase: e.phase || null, round: e.round, reason: e.reason || null, assist: e.assist || null,
            askedAt: e.askedAt || null, status: e.status || 'open', answeredAt: e.answeredAt || null,
            questions: e.questions, answers,
            answered: answers.filter((a) => e.status === 'answered' || !emptyAnswer(a)).length, total: e.questions.length,
        };
    }).sort((a, b) => toMs(a.askedAt) - toMs(b.askedAt));
}

/**
 * モニターで外した 🙋 の覚え（issue 番号 → `{ at, seenGone }`）を、新しい Project の一覧に合わせて減らす
 * （純粋関数）。`at` は外した時刻、`seenGone` は「外したあと、一覧で 🙋 が外れて見えたことがある」。
 * - 一覧に無いもの・一覧で 🙋 が外れて見えて Blocked でもないものは、もう覚えておかなくてよい。
 * - Blocked のままの item は、🙋 が外れて見えても残す（#3596）。daemon は先に GitHub の 🙋 を外すので、
 *   次の tick の一覧はふつう 🙋 が無い。ここで消すと、モニターで答えた実作業の判断待ちと、ラベルを外しただけの
 *   Blocked を {@link blockedResumePhase} が見分けられず、triage に回ってしまう。
 * - 一度外れて見えたあとに 🙋 が見えたら、人間が考え直して付け直したとみなして消す（#3601）。
 *   外れて見える前に 🙋 が見えるのは、一覧の読み直しが遅れているだけなので残す。
 * 覚えは worker を起こすときに monitor-answers.js の `deliverMonitorAnswers` が消し、Status が Blocked から
 * 動けばここで消える。古い形（数だけ = 外した時刻）は、まだ外れて見えていないものとして読む
 * （覚えはメモリだけで daemon の起動で空になるので、ふだんは来ない。手で作った state への備え）。
 * @param {object} releases issue 番号 → `{ at, seenGone }`
 * @param {object[]} items listItems の結果
 * @returns {object}
 */
function pruneMonitorReleases(releases, items) {
    const byIssue = new Map((items || []).map((it) => [it.issue, it]));
    const out = {};
    for (const [k, v] of Object.entries(releases || {})) {
        const it = byIssue.get(Number(k));
        if (!it) continue;
        const rec = v && typeof v === 'object' ? { at: v.at, seenGone: Boolean(v.seenGone) } : { at: v, seenGone: false };
        if (it.hitlLabel) {
            if (!rec.seenGone) out[k] = rec;
        } else if (it.status === 'Blocked') {
            out[k] = { ...rec, seenGone: true };
        }
    }
    return out;
}

/**
 * モニターの答えの置き場から片づける Issue を選ぶ（純粋関数・#3786）。置き場の項目は、worker を起こすときの
 * `take` でだけ消えるので、worker が二度と起きない Issue（閉じた・PR がマージされた・セッションが引き取った）では
 * 答えた質問が残り続ける。Project の Status が終端（{@link TERMINAL_STATUSES}）の Issue を選ぶ。
 * GitHub で閉じた Issue は、tick の closed 整合（`applyClosedReconcile`）が Close にそろえるので、ここでは Status だけを見る。
 * Project に見つからない Issue（アーカイブされた・入れていない）は Status が無いので、GitHub で閉じていると
 * 分かったもの（closedSet）だけを選ぶ（#3795）。開いている Issue（答え済みで worker を待っているもの）は残す。
 * @param {Array<number|string>} storeIssues 置き場にある Issue の番号
 * @param {object[]} items listItems の結果
 * @param {Set<number>|number[]} [closedSet] GitHub で閉じていると分かった番号
 * @returns {number[]} 片づける Issue の番号
 */
function selectClosedAnswerIssues(storeIssues, items, closedSet) {
    const closed = closedSet instanceof Set ? closedSet : new Set(closedSet || []);
    const statusByIssue = new Map((items || []).filter(Boolean).map((it) => [it.issue, it.status]));
    return (storeIssues || []).map(Number)
        .filter((n) => (statusByIssue.has(n) ? TERMINAL_STATUSES.has(statusByIssue.get(n)) : closed.has(n)));
}

/**
 * 置き場にあって Project に無い Issue を選ぶ（純粋関数・#3795）。{@link selectClosedCheckIssues} は Project の item しか
 * 見ないので、これを足して閉じたかを確かめる。閉じていれば片づくので、残るのは開いているものだけ（数は少ない）。
 * @param {Array<number|string>} storeIssues 置き場にある Issue の番号
 * @param {object[]} items listItems の結果
 * @returns {number[]} state を確認すべき Issue の番号
 */
function selectUnlistedAnswerIssues(storeIssues, items) {
    const listed = new Set((items || []).filter(Boolean).map((it) => it.issue));
    return (storeIssues || []).map(Number).filter((n) => !listed.has(n));
}

/**
 * phaseForItem に渡す ctx に「モニターで 🙋 を外した」を足す（純粋関数・{@link isGateReleased}）。
 * @param {object} contexts issue 番号 → ctx
 * @param {object} releases issue 番号 → ms
 * @returns {object} 新しい contexts
 */
function withMonitorReleases(contexts, releases) {
    const out = { ...(contexts || {}) };
    for (const k of Object.keys(releases || {})) out[k] = { ...(out[k] || {}), monitorReleased: true };
    return out;
}

/**
 * `POST /delegate`（モニターの「AI に任せる」・#2404）の body を検証する（純粋関数）。body: `{issue}`。
 * @param {object} body
 * @returns {{ok:boolean, error?:string, issue?:number}}
 */
function normalizeDelegateBody(body) {
    if (!body || typeof body !== 'object') return { ok: false, error: 'body must be an object' };
    const issue = typeof body.issue === 'string' && /^\d+$/.test(body.issue) ? Number(body.issue) : body.issue;
    if (!Number.isInteger(issue) || issue <= 0) return { ok: false, error: 'issue (positive integer) required' };
    // 人間の作業（🙋 付きの Backlog の Issue）を AI に渡すと確かめたか（#3167）。true のときだけ
    return { ok: true, issue, confirmHumanWork: body.confirmHumanWork === true };
}

/**
 * item に 🙋 が付いているか。listItems の item は `hitlLabel`、俯瞰ボード（`GET /board`）の item は `hitl` で持つので、
 * どちらの形でも読めるようにする（#2404）。
 * @param {object|null} item
 * @returns {boolean}
 */
function itemHasHitl(item) {
    if (!item) return false;
    return Boolean(item.hitlLabel !== undefined ? item.hitlLabel : item.hitl);
}

/**
 * 「答えたのに 🙋 が付いたまま」を調べる item と、その open PR（純粋関数・#2719）。
 * 🙋 の付いた非終端の item だけ（Icebox・分解済み EPIC のトラッカー・人間の作業の Backlog は除く）。
 * worker が動いている item は除く（AI の番）。
 * @param {object[]} items board の items（hitl / status / aiStatus / kind / labels / tracker / prs）
 * @param {object} [opts] { running: Iterable<number> }
 * @returns {Array<{issue:number, pr:(number|null)}>}
 */
function selectHitlActivityTargets(items, opts = {}) {
    const running = new Set(opts.running || []);
    const out = [];
    for (const it of items || []) {
        if (!it || !itemHasHitl(it) || running.has(it.issue)) continue;
        const status = it.status || 'New Item';
        if (TERMINAL_STATUSES.has(status) || status === 'Icebox') continue;
        if (isTaskItem(it) || it.tracker || isTrackerItem(it) || it.aiStatus === 'EPIC Decomposed') continue;
        if (status === 'Backlog' && it.aiStatus !== 'Discussing') continue;
        const pr = (it.prs || []).find((p) => p && p.state === 'OPEN' && Number.isInteger(p.number));
        out.push({ issue: it.issue, pr: pr ? pr.number : null });
    }
    return out;
}

/**
 * まだ対応していない Request changes のうち、書いた人の権限が分からない（問い合わせに失敗した）ものを選ぶ（純粋関数・#2900）。
 * 指示としては読まない（{@link selectRequestedReviews} が除く）が、自動マージでは「人間の Request changes かもしれない」ので
 * 見落とさずに待つ（一時的な失敗で、人間の Request changes を飛ばしてマージしない）。
 * @param {Array<{id:number, state:string, user?:{login?:string,type?:string}}>} reviews
 * @param {Array<{body?:string, user?:object}>} comments 対応済みの印を探す PR の会話コメント
 * @param {Object<string,(string|null)>|Map<string,(string|null)>} [permissions]
 * @returns {Array<object>}
 */
function unknownAuthorRequestedReviews(reviews, comments, permissions) {
    const handled = handledReviewIds(comments);
    return (reviews || []).filter((r) => r && r.state === 'CHANGES_REQUESTED' && r.user && r.user.login
        && !isBotUser(r.user) && permissionOf(permissions, r.user.login) === null && !handled.has(Number(r.id)));
}

/**
 * Issue / PR の timeline（GraphQL の timelineItems と labels）を、判定に使う形にする（純粋関数・#2719）。
 * 人間かどうかは author の `__typename`（User なら人間、Bot・Mannequin などは人間ではない）と、
 * リポジトリへの書きこみの権限（{@link isTrustedAuthor}・#2900）で見る。
 * @param {object|null} node issue(number:N) / pullRequest(number:N) の `{ labels{nodes{name}}, timelineItems{nodes} }`
 * @param {Object<string,string>|Map<string,string>} [permissions] author の login → 権限。無い人は人間とみなさない
 * @returns {{hitl:boolean, events:Array<{type:string, at:number, human?:boolean, url?:(string|null), state?:(string|null)}>}|null}
 */
function normalizeHitlTimeline(node, permissions) {
    if (!node) return null;
    const labels = ((node.labels && node.labels.nodes) || []).map((l) => l && l.name);
    const events = [];
    for (const n of (node.timelineItems && node.timelineItems.nodes) || []) {
        if (!n) continue;
        // 書きこみの権限がある人だけを「人間が答えた」とみなす（外部の人のコメントで知らせない・#2900）
        const human = Boolean(n.author && n.author.__typename === 'User' && isTrustedAuthor(n.author, permissions));
        if (n.__typename === 'LabeledEvent') {
            if (n.label && n.label.name === HITL_LABEL) events.push({ type: 'labeled', at: toMs(n.createdAt) });
        } else if (n.__typename === 'IssueComment') {
            events.push({ type: 'comment', at: toMs(n.createdAt), human, url: n.url || null });
        } else if (n.__typename === 'PullRequestReview') {
            events.push({ type: 'review', at: toMs(n.submittedAt || n.createdAt), human, url: n.url || null, state: n.state || null });
        }
    }
    return { hitl: labels.includes(HITL_LABEL), events: events.filter((e) => Number.isFinite(e.at)) };
}

/**
 * Issue / PR の timeline から「🙋 を外した」を取り出す（純粋関数・#2725）。人間かどうかは
 * {@link normalizeHitlTimeline} と同じく、actor の `__typename` が User で、書きこみの権限がある人（{@link isTrustedAuthor}）。
 * autopilot の Bot・ほかの bot が外したものは人間の解除にしない。
 * @param {object|null} node issue(number:N) / pullRequest(number:N) の `{ timelineItems{nodes} }`（UnlabeledEvent）
 * @param {Object<string,string>|Map<string,string>} [permissions] actor の login → 権限
 * @returns {Array<{at:number, human:boolean}>}
 */
function normalizeHitlUnlabels(node, permissions) {
    const out = [];
    for (const n of (node && node.timelineItems && node.timelineItems.nodes) || []) {
        if (!n || n.__typename !== 'UnlabeledEvent' || !n.label || n.label.name !== HITL_LABEL) continue;
        const at = toMs(n.createdAt);
        if (!at) continue;
        out.push({ at, human: Boolean(n.actor && n.actor.__typename === 'User' && isTrustedAuthor(n.actor, permissions)) });
    }
    return out;
}

/**
 * 🙋 の付け外しの記録を、外した人が信じてよい人間かまで読む（純粋関数・#5042）。古い順。
 * @param {object|null} node timelineItems を持つ Issue
 * @param {object|Map} permissions login → 権限
 * @returns {Array<{at:number, removed:boolean, login:(string|null), human:boolean, known:boolean}>}
 *   known は、だれがしたか・その人の権限が分かっているか（App と、書いた人の無いものは分かっている扱い）
 */
function normalizeHitlEvents(node, permissions) {
    const out = [];
    for (const n of (node && node.timelineItems && node.timelineItems.nodes) || []) {
        if (!n || !['LabeledEvent', 'UnlabeledEvent'].includes(n.__typename) || !n.label || n.label.name !== HITL_LABEL) continue;
        const login = (n.actor && n.actor.login) || null;
        out.push({
            at: toMs(n.createdAt), removed: n.__typename === 'UnlabeledEvent', login, human: isTrustedHuman(n.actor, permissions),
            known: !login || isAppUser(n.actor) || permissionOf(permissions, login) !== null,
        });
    }
    return out;
}

/**
 * 🙋 が外れていることを、人間のゴーサインとみなしてよいか（純粋関数・#5042）。見るのは最後の付け外しだけ:
 * 人間が外したあとに Bot が付けて外し直したものも、最後が Bot なので通さない。
 *  - `ok`: 書きこみの権限がある人間が外した
 *  - `block`: Bot・権限の無い人が外した、または外した記録が無い
 *  - `unavailable`: 外した記録がまだ一覧に出ない・権限を引けなかった（次の tick で見直す）
 * @param {ReturnType<typeof normalizeHitlEvents>} events
 * @returns {{action: ('ok'|'block'|'unavailable'), login?: (string|null)}}
 */
function hitlReleasePlan(events) {
    const last = (events || [])[(events || []).length - 1];
    if (!last) return { action: 'block', login: null };
    if (last.removed && last.human) return { action: 'ok' };
    if (!last.removed || !last.known) return { action: 'unavailable' };
    return { action: 'block', login: last.login };
}

/** 人間が答えたと見るレビューの状態（下書き PENDING と DISMISSED は答えにしない・#2719） */
const ANSWER_REVIEW_STATES = new Set(['CHANGES_REQUESTED', 'COMMENTED', 'APPROVED']);

/**
 * 「答えたのに 🙋 が付いたまま」か（純粋関数・#2719）。最後に 🙋 が付いたあとに、人間のコメントか
 * レビュー（Request changes など）が Issue か PR にあり、**両方の面**にまだ 🙋 が残っているときだけ返す。
 * 片方の面を外していれば解除なので出さない（I2・OR 解除）。🙋 を付けた時刻が timeline に見つからない
 * ときも出さない（安全側）。ゲートは解かない。モニターが知らせとボタンを出すための材料。
 * @param {{issue:(object|null), pr:(object|null)}} activity {@link normalizeHitlTimeline} の結果を面ごとに
 * @returns {{at:number, kind:('review'|'comment'), face:('issue'|'pr'), url:(string|null), state:(string|null)}|null}
 */
function hitlAnsweredAfter(activity) {
    const a = activity || {};
    const faces = [['issue', a.issue], ['pr', a.pr]].filter((f) => f[1]);
    if (!a.issue || !a.issue.hitl) return null;
    if (a.pr && !a.pr.hitl) return null;
    let setAt = -Infinity;
    for (const [, f] of faces) for (const e of f.events || []) if (e.type === 'labeled' && e.at > setAt) setAt = e.at;
    if (!Number.isFinite(setAt)) return null;
    let latest = null;
    for (const [face, f] of faces) {
        for (const e of f.events || []) {
            if (!e.human || e.at <= setAt) continue;
            if (e.type === 'review' && !ANSWER_REVIEW_STATES.has(e.state)) continue;
            if (e.type !== 'comment' && e.type !== 'review') continue;
            if (!latest || e.at > latest.at) {
                latest = { at: e.at, kind: e.type, face, url: e.url || null, state: e.state || null };
            }
        }
    }
    return latest;
}

/**
 * 「AI に任せる」で何をするかを決める（純粋関数・#2404）。人間が押すので、人間が GitHub で 🙋 を外す /
 * Status を動かすのと同じ意味の操作だけを選ぶ（`.claude/rules/human-wait.md` の表）。
 *
 * - Project に無い・worker が実行中・答え待ちの質問がある → 受けない（4xx）
 * - Kind=Task → 受けない（409 `task`・#4642）。Sprint Backlog へ動かしても 🙋 を外しても、進む段が無い
 * - 止まった EPIC（🧭 tracking。`epicHalted` か、In Progress でない Release Check）→ 受けない（409 `halted`・#6089）
 * - 🙋 が無い → 受けない（409 `not-human-wait`）。ただし、まだ分解していない EPIC（Backlog・Kind=EPIC・
 *   Discussing でない）は 🙋 が無くても受ける。モニターで質問に答えると 🙋 は外れるが Status は Backlog のまま
 *   残り、作業机は 🙋 を見ずに「分解を始めてもらう」を出すため（human-action.js と条件をそろえる・#2862）
 * - 設計がまだの EPIC（本文に合意の行が無い）と、その子で、始める段へ進むもの → 受けない（409 `undesigned`・#6029）。
 *   板の `designBlock`（epic-design-gate.js の designBlocks）を見る。押したときは delegateOnce が GitHub の本文で確かめ直す
 * - 分解済みの EPIC のリリース確認（🧭 tracking・In Progress / Release Check か Awaiting Continuation）→ 🙋 を外す（release-check へ）
 * - 分解済みの EPIC（🧭 tracking・In Progress / EPIC Decomposed）→ 受けない。出口は「子が全部済んだら人間が閉じる」
 * - まだ分解していない EPIC（Backlog・Kind=EPIC）→ Status を Sprint Backlog にして 🙋 を外す（decompose へ）
 * - Backlog の Issue（Kind=EPIC 以外。Discussing でない）→ Status を Sprint Backlog にして 🙋 を外す（start・#3167）。
 *   🙋 が無いもの（triage が「いまは進めない」と置いたもの）は 🙋 が無くても受ける。🙋 の付いたもの（人間がする作業）は、
 *   人間が「AI に渡す」と確かめたとき（`opts.confirmHumanWork`）だけ受け、ほかは断る（409 `human-work`）
 * - それ以外 → 🙋 を外すだけ。ただし外しても autopilot が進める段が無い（`phaseForItem` が null）なら受けない
 *   （例: セッションの作業の In Progress・AI Status 空）。外したのに何も起きない、を作らない（I3 と同じ考え）
 *
 * @param {object|null} item Project の item { issue, status, aiStatus, kind, hitlLabel, labels }
 * @param {object} [opts] { running:boolean, openQuestions:boolean, pr:boolean, confirmHumanWork:boolean }
 * @returns {{ok:boolean, status:number, code?:string, error?:string, action?:'release'|'decompose'|'start',
 *   intents?:Array<{field:string, value:(string|null)}>, nextPhase?:string}}
 */
function planDelegate(item, opts = {}) {
    const no = (status, code, error) => ({ ok: false, status, code, error });
    if (!item) return no(404, 'unknown-item', 'not a board item');
    if (isTaskItem(item)) return no(409, 'task', 'Kind=Task is not handled by issue phases');
    // 止まった EPIC（#6089）。🙋 を外しても phaseForItem が null なので、「もう進んでいる」と取り違えない
    const resting = TERMINAL_STATUSES.has(item.status) || ['In Progress', 'Backlog', 'Icebox'].includes(item.status);
    if (!opts.running && !opts.openQuestions && hasTrackingLabel(item)
        && (epicHalted(item) || (itemHasHitl(item) && !resting && item.aiStatus === RELEASE_CHECK_AI_STATUS))) return no(409, 'halted', 'the EPIC is stopped');
    if (!itemHasHitl(item) && !isBacklogEpic(item) && !isBacklogIssue(item)) return no(409, 'not-human-wait', 'no 🙋 HITL label');
    if (opts.running) return no(409, 'running', 'worker is running');
    if (opts.openQuestions) return no(409, 'open-questions', 'has questions to answer: use POST /answer');
    const status = item.status || 'New Item';
    if (TERMINAL_STATUSES.has(status) || status === 'Icebox') return no(409, 'resting', `status is ${status}`);
    // リリース確認（#2430）の 🙋 を外すと、release-check が結果を受ける（結果が無ければ観点をまとめ直す）
    if (hasTrackingLabel(item) && status === 'In Progress' && item.aiStatus === RELEASE_CHECK_AI_STATUS) {
        return { ok: true, status: 200, action: 'release', intents: [], nextPhase: 'release-check' };
    }
    // リリース確認の区切りのあと（#4353・#4446）: 🙋 を外すと release-check が続きから再開する（phaseForItem と同じ条件）
    if (hasTrackingLabel(item) && status === 'In Progress' && item.aiStatus === AWAITING_CONTINUATION_STATUS) {
        return { ok: true, status: 200, action: 'release', intents: [], nextPhase: 'release-check' };
    }
    if (hasTrackingLabel(item) || (status === 'In Progress' && item.aiStatus === 'EPIC Decomposed')) {
        return no(409, 'tracker', 'decomposed EPIC: close it when all sub-issues are done');
    }
    let action = 'release';
    let intents = [];
    if (status === 'Backlog' && item.aiStatus !== 'Discussing') {
        if (item.kind !== 'EPIC' && itemHasHitl(item) && !opts.confirmHumanWork) {
            return no(409, 'human-work', 'Backlog Issue with 🙋 is human work: confirm to hand it over to AI');
        }
        action = item.kind === 'EPIC' ? 'decompose' : 'start';
        intents = [{ field: 'Status', value: 'Sprint Backlog' }];
    }
    const projected = {
        ...item, status: action === 'release' ? status : 'Sprint Backlog', hitlLabel: false, hitl: false,
    };
    const nextPhase = phaseForItem(projected, { monitorReleased: true, pr: Boolean(opts.pr) });
    if (!nextPhase) return no(409, 'no-ai-phase', 'autopilot has nothing to do after releasing 🙋');
    if (item.designBlock && isDesignStart(item, nextPhase)) return no(409, 'undesigned', `EPIC #${item.designBlock} has no agreement line`);
    return { ok: true, status: 200, action, intents, nextPhase };
}

/** 「AI に任せる」を断ったときにモニターのトーストへ出す文（code ごと・#2862）。何をすればよいかを書く */
const DELEGATE_REFUSAL_MESSAGES = {
    'unknown-item': 'Project に無い Issue です。モニターを更新してから、もう一度押してください',
    'not-human-wait': '🙋 が付いていないので任せられません（もう AI の番か、人間の番ではありません）。モニターを更新して、状態を確かめてください',
    task: 'タスク（Kind=Task）の Issue は、「AI に任せる」では進みません。人間が GitHub で 🙋 を外すと、予定どおりに AI が行います',
    running: 'AI が作業中です。終わってから、もう一度押してください',
    'open-questions': '答え待ちの質問があります。作業机のその行で答えてください',
    resting: 'Icebox・Close・Done の Issue は任せられません。続けるなら、GitHub で Status を戻してください',
    tracker: '分解済みの EPIC は任せられません。子が全部済んだら、EPIC を閉じてください',
    halted: 'EPIC が止まっているので、AI に渡せません。作業机のその行から進めてください（理由は Issue のコメントにあります）',
    'human-work': '人間がする作業（🙋 の付いた Backlog の Issue）です。AI に渡すなら、行の ⋯ の「AI に始めてもらう」で確かめてから渡してください',
    undesigned: '設計がまだの EPIC なので始められません。受け入れ基準を人間と合意して、EPIC の本文に「合意:」の行を書いてから始めてください',
    'no-ai-phase': '🙋 を外しても、AI が進める段がありません。Issue を開いて Status と AI Status を確かめてください',
    'no-instruction-phase': '指示を書けるのは、レビューの指摘を直す段（address-review）だけです',
    'bad-instruction': '指示の文が正しくありません（空か、長すぎます）',
    'in-flight': 'いま任せている最中です。少し待ってから、モニターを更新してください',
    'ai-turn': 'AI が確かめ・直しを始めています。頼まずに、モニターの行を直しました。済むと人間の番になります',
    'already-released': 'GitHub で 🙋 がもう外れています（AI の番です）。頼まずに、モニターの行を直しました',
    'already-closed': 'GitHub でもう閉じられています。頼まずに、モニターの行を直しました',
    'no-pr': '開いている PR が見つからないので、指示を書けませんでした',
};

/**
 * 「AI に任せる」を断った理由を、人間向けの日本語の文にする（純粋関数・#2862）。
 * @param {string|null} code {@link planDelegate} などの理由のコード
 * @returns {string}
 */
function delegateRefusalMessage(code) {
    return DELEGATE_REFUSAL_MESSAGES[code] || ('任せられませんでした（' + (code || '理由不明') + '）。Issue を開いて状態を確かめてください');
}

/**
 * 「AI に任せる」を押したときに GitHub のその 1 件を読み直して、もう頼まなくてよくなっていたか（純粋関数・#6028）。
 * ボードは最大で数分古いので、そのあいだに人間が GitHub で閉じた・🙋 を外したものを、もう一度頼まない。
 * Backlog は、🙋 が外れていても Status を動かさないと進まないので、頼んでよい（{@link planDelegate} と同じ）。
 * @param {object} item board item
 * @param {{state:string, labels:string[]}} meta GitHub のいまの姿
 * @returns {'already-closed'|'already-released'|null}
 */
function delegateStaleCode(item, meta) {
    if (meta.state === 'CLOSED') return 'already-closed';
    if (item.status !== 'Backlog' && !(meta.labels || []).includes(HITL_LABEL)) return 'already-released';
    return null;
}

/**
 * まだ分解していない EPIC（Backlog・Kind=EPIC・Discussing でない）か（純粋関数・#2862）。出口は人間が
 * Sprint Backlog へ動かすことだけなので、🙋 の有無によらず人間の番として扱う（{@link planDelegate} と
 * {@link humanWaitRows}。作業机の「分解を始めてもらう」と同じ条件）。
 * @param {object|null} item board item
 * @returns {boolean}
 */
function isBacklogEpic(item) {
    return Boolean(item) && item.status === 'Backlog' && item.kind === 'EPIC' && item.aiStatus !== 'Discussing';
}

/**
 * Backlog の Issue（Kind=EPIC・Task 以外・Discussing でない）か（純粋関数・#3167）。モニターの「AI に始めてもらう」で
 * Sprint Backlog へ動かせる（{@link planDelegate} の start）。🙋 の付いたものは人間がする作業で、人間の確かめが要る。
 * @param {object|null} item board item
 * @returns {boolean}
 */
function isBacklogIssue(item) {
    return Boolean(item) && item.status === 'Backlog' && item.kind !== 'EPIC' && !isTaskItem(item) && item.aiStatus !== 'Discussing';
}

/**
 * モニターの「作業机」の人間待ち（🙋 HITL。まだ分解していない EPIC は 🙋 が無くても）の行（純粋関数・#2404）。各行に「AI に任せる」が押せるか
 * （{@link planDelegate}）を付ける。終端の item は出さない。Board 順のまま。
 * @param {object[]} items board の items
 * @param {object} [opts] { running:Iterable<number>, questionIssues:Iterable<number> }
 * @returns {Array<{issue:number, title:(string|null), status:string, aiStatus:(string|null), kind:(string|null),
 *   delegate:{ok:boolean, action?:string, nextPhase?:string, code?:string, error?:string}}>}
 */
function humanWaitRows(items, opts = {}) {
    const running = new Set(opts.running || []);
    const questions = new Set(opts.questionIssues || []);
    // まだ分解していない EPIC は 🙋 が外れていても人間の番（質問に答えたあと・#2862）
    return (items || []).filter((it) => (itemHasHitl(it) || isBacklogEpic(it)) && !TERMINAL_STATUSES.has(it.status)).map((it) => {
        const p = planDelegate(it, { running: running.has(it.issue), openQuestions: questions.has(it.issue), pr: Boolean(it.prs && it.prs.length) });
        const delegate = p.ok ? { ok: true, action: p.action, nextPhase: p.nextPhase } : { ok: false, code: p.code, error: p.error };
        return {
            issue: it.issue, title: it.title || null, status: it.status || 'New Item', aiStatus: it.aiStatus || null,
            kind: it.kind || null, delegate,
        };
    });
}

/**
 * devcontainer の外（ホスト）では autopilot を起動しない（#2923）。
 * ホストには本番のデータ・admin の権限・cdk deploy の資格がある。公開リポジトリの文を読んで動く
 * autopilot をそこで動かさない（決まりの正は `.claude/rules/host-handoff.md` の「コンテナとホストの役割」）。
 * 外せる口（環境変数）は作らない。印が無いときは外とみなす（安全側）。
 * @param {{dockerenvExists?:boolean, env?:object}} [input] /.dockerenv があるか・環境変数
 * @returns {{inside:boolean, reason:(string|null)}}
 */
function containerGuard(input = {}) {
    const env = input.env || {};
    // 印は /.dockerenv と REMOTE_CONTAINERS=true だけ（#4013）
    const inside = input.dockerenvExists === true || env.REMOTE_CONTAINERS === 'true';
    if (inside) return { inside: true, reason: null };
    return {
        inside: false,
        reason: 'autopilot は devcontainer の中でだけ起動します。ここはコンテナの外（ホスト）なので起動しません' +
            '（/.dockerenv も REMOTE_CONTAINERS=true もありません）。' +
            'ホスト用の clone の bin/devc enter でコンテナに入ってから起動してください（.claude/rules/host-handoff.md の「コンテナとホストの役割」）。',
    };
}

/** containerGuard で止めたときの終了コード（EX_CONFIG。autopilot-supervise はこの値では再起動しない・#2923）。 */
const CONTAINER_GUARD_EXIT_CODE = 78;

module.exports = {
    containerGuard,
    CONTAINER_GUARD_EXIT_CODE,
    MAX_MONITOR_NOTE,
    monitorQuestionsMarker,
    monitorAnswerMarker,
    findMonitorQuestionsComments,
    QUESTIONS_HOLD_PHASES,
    QUESTIONS_HOLD_STATUSES,
    needsPendingQuestionsCheck,
    questionsHoldMarker,
    pendingMonitorQuestions,
    questionsHoldPlan,
    renderMonitorQuestionsComment, assistToQuestions, ASSIST_QUESTION_ID, ASSIST_KIND_LABELS, HOST_CHECKOUT_PREFIX,
    planMonitorQuestionsComment,
    normalizeAskInput,
    normalizeQuestionsRegistration,
    planQuestionsRegistration,
    normalizeMonitorAnswerBody,
    requestBodyShape, failureRequestInfo, REQUEST_SHAPE_MAX_CHARS, REQUEST_UA_MAX_CHARS,
    planMonitorAnswer,
    renderMonitorAnswerComment,
    planMonitorAnswerComments,
    renderMonitorAnswersForPrompt,
    monitorQuestionsView,
    pruneMonitorReleases,
    selectClosedAnswerIssues,
    selectUnlistedAnswerIssues,
    withMonitorReleases,
    normalizeDelegateBody,
    itemHasHitl,
    isBacklogEpic,
    isBacklogIssue,
    planDelegate,
    DELEGATE_REFUSAL_MESSAGES,
    delegateRefusalMessage,
    humanWaitRows,
    PHASE_BY_COMMAND,
    PHASE_BY_AI_STATUS,
    IN_FLIGHT_WORK_PHASE_BY_AI_STATUS,
    liveWorkerIssuesFromSessions,
    selectStalledInFlightItems,
    pruneStopRequests,
    stopRequestsAfterRun,
    handOffAiStatusFromIntents,
    classifyInFlightRecovery,
    PROMPT_DIR,
    phasePromptCommand,
    DEFAULT_CLAUDE_COMMAND,
    PERSONAL_TOKEN_ENV_KEYS,
    workerLaunchEnv,
    workerLaunchCommand,
    DEFAULT_BASE_BRANCH,
    parseBaseBranch,
    dropBaseDirective,
    parseAfterIssues,
    directivesOnFetchFailure,
    directivesBlockDispatch,
    directiveIssuesToForget,
    unresolvedAfterIssues,
    splitAfterLoop, delegateStaleCode,
    isInfraItem,
    infraIssueSet,
    shouldCloseIssueOnMerge,
    parseAssigneeDirective,
    resolveOwner,
    AUTOPILOT_BRANCH_PREFIX,
    autopilotHeadBranch,
    hasMergedHeadPr,
    resolveBaseRef,
    shouldCleanupWorktree,
    isDevServerCommand,
    isBrowserCommand,
    leftoverKind,
    worktreeIssueFromCwd,
    devServerIssues,
    selectLeftoversToStop,
    baseFollowConflictBody,
    resolveConflictFailureBody,
    classifyDirtyWorktree,
    dirtyWorktreeBlockBody,
    humanStepsText,
    prConflictState,
    canResolveConflict,
    shouldPushAfterFollow,
    applyResult,
    blockedResumePhase,
    keepSprintBacklogIntents,
    startEpicChildIntents,
    mayStartEpicChild,
    subIssueSetupIntents,
    FOLLOW_UP_MODES,
    DEFAULT_FOLLOW_UP_SIZE,
    normalizeFollowUps,
    followUpEnrollPlan,
    EPIC_STAGE_FIELD,
    EPIC_STAGE_DESIGN,
    hitlDesireFromResult,
    isHitlReleased,
    isGateReleased,
    addressReviewMarker,
    handledInstructionIds,
    MONITOR_INSTRUCTION_MARKER,
    MAX_MONITOR_INSTRUCTION,
    isMonitorInstructionComment,
    AUTOPILOT_BOT_LOGIN,
    AUTOPILOT_BOT_ID,
    normalizeBotLogin,
    botIdentityFromEnv,
    parseBotEmailOutput,
    botIdentityMismatchLine,
    chooseAutopilotBot,
    setAutopilotBot,
    getAutopilotBot,
    autopilotBotEnv,
    CI_BOT_LOGIN,
    TRUSTED_PERMISSIONS,
    AUTOPILOT_MARKER_PREFIX,
    PERMISSION_CACHE_TTL_MS,
    PERMISSION_FAILURE_TTL_MS,
    loginKey,
    isAutopilotBot,
    isCiBot,
    isBotAccount,
    HOST_ONLY_LABEL,
    isHostOnlyItem,
    isBotKind,
    isAutopilotMarkerComment,
    isBotUser,
    permissionOf,
    isTrustedAuthor,
    permissionLoginsFor,
    permissionCachePlan,
    screenComments,
    untrustedLogLine,
    UNTRUSTED_ISSUE_MARKER,
    normalizeIssueAuthorship,
    issueTrustLogins,
    issueTrustPlan,
    isTrustedHuman,
    loginLabel,
    normalizeHitlEvents,
    hitlReleasePlan,
    untrustedIssueBody,
    hasUntrustedIssueComment,
    monitorInstructionText,
    renderMonitorInstructionComment,
    selectMonitorInstructions,
    normalizeDelegateInstruction,
    planMonitorInstructionPost,
    openPrNumber,
    reviewFindingsView,
    handledReviewIds,
    selectRequestedReviews,
    unknownAuthorRequestedReviews,
    extractCommentRefs,
    toMs,
    progressOnMerge,
    MERGE_CHECK_STATUSES,
    selectMergeCandidates,
    mergeProgressionIntents,
    TERMINAL_STATUSES,
    selectClosedToReconcile,
    excludeClosedItems,
    closedRunIntents,
    phaseForItem,
    isActionable,
    isStuckCandidate,
    isShotWaiting,
    itemOwner,
    ownsItem,
    isAssignee,
    statusRank,
    orderItemsLikeBoard,
    selectActionable,
    promptStillInInput,
    acceptWindowFor,
    planResend,
    evaluate,
    sanitizeForSurface,
    escapeMarkers,
    isAuthError,
    BOT_TOKEN_UNAVAILABLE,
    botTokenFromOutput,
    authRecoveryPatch,
    authNoticeKind,
    DEFAULT_WATCHDOG,
    AUTOPILOT_LABEL,
    HITL_LABEL,
    HUMAN_REVIEW_LABEL,
    PROTECTED_PATH_PATTERNS,
    protectedPaths,
    RULE_AREA_PATH_PREFIXES,
    touchedRuleAreas,
    rulePathPatterns,
    scopedRuleFilesFor,
    TRACKING_LABEL,
    WAITING_LABEL,
    AFTER_RELEASE_LABEL,
    SPIKE_LABEL,
    isSpikeItem,
    spikeLabelAction,
    HUMAN_WAIT_REASONS,
    humanWaitReason,
    humanWaitUrl,
    humanWaitGroups,
    renderHumanWaitsHtml,
    INFRA_LABEL,
    LATER_LABEL,
    EPIC_STAGE_FIELD,
    EPIC_STAGE_NOT_READY,
    EPIC_WAIT_FIELD,
    EXISTING_BUG_LABEL,
    SPEC_CHANGE_LABEL,
    PRIVACY_LABEL,
    hasLaterLabel,
    laterLabelDiff,
    withLaterLabel,
    canToggleLater,
    effectiveLater,
    splitLaterBoard,
    laterPendingReducer,
    splitPrsForTitle,
    issueCopyText,
    TASK_KIND,
    isTaskItem,
    selectTaskIssueItems,
    isTrackerItem,
    hasTrackingLabel,
    waitingLabelAction,
    selectHitlAfterWaitItems,
    selectStaleWaitingItems,
    STICKY_MARKER,
    LEGACY_STICKY_MARKERS,
    STICKY_MARKERS,
    isStickyComment,
    selectStickyCommentIds,
    selectMarkedCommentIds,
    selectMarkedComments,
    stickyUpsertPlan,
    rateLimitPlan,
    rateThresholdsOf,
    isRateLimitError, bootRateLimitWait, restoredHumanPause, humanPauseFileAction,
    READ_EXHAUSTION_DEFAULT_MS, rateLimitResetFromError, readExhaustionFromError, isReadExhausted,
    shouldRetryReadWithBot, withReadExhaustion, clockHm, readFallbackNotice, rateLimitSurfaceMessage,
    DEFAULT_USAGE_PAUSE_THRESHOLDS,
    USAGE_WINDOW_FALLBACK_MS,
    usageResetMs,
    usagePausePlan,
    usageForceOverrides,
    usagePauseAction,
    selectClosedCheckIssues,
    PR_LINK_MARKER,
    needsPrLinkSticky,
    renderPrLinkSticky,
    HUMAN_GATE_STATUSES,
    RELEASE_CHECK_AI_STATUS,
    isGateItem,
    dodHandoffMarker,
    isDodHandoffComment,
    hasDodHandoffComment,
    extractPreviewUrl,
    extractDodChecklist,
    needsDodHandoff,
    dodHandoffBody,
    PR_SYNC_STATUSES,
    READY_STATUSES,
    selectPrSyncCandidates,
    selectBoardItems,
    normalizeBoardEnrichment, normalizeBoardPr,
    selectHitlActivityTargets,
    normalizeHitlTimeline, normalizeHitlUnlabels,
    hitlAnsweredAfter,
    BOARD_WATCH_TTL_MS,
    BOARD_UPKEEP_MS,
    shouldReuseItemsCache,
    ITEMS_MEMO_TTL_MS,
    listItemsMemoAction,
    itemsMemoTtlMs,
    ARCHIVE_AFTER_DAYS,
    ARCHIVE_MAX_PER_TICK,
    ARCHIVE_RESTORE_SKIP_DAYS,
    archiveAfterDays,
    selectArchivableItems,
    archiveBookkeeping,
    shouldRefreshBoardPeriodic,
    TRACKER_STICKY_MARKER,
    needsTrackerSticky,
    renderTrackerSticky,
    desiredDraft,
    draftAction,
    isSteadyStateHitlGate,
    hitlLabelAction,
    labelActions,
    healingLabelActions,
    selectLabelHealingItems,
    selectSubIssueCountTargets,
    renderSticky,
    applyIntentsToItem,
    AWAITING_CONTINUATION_STATUS,
    isCheckpointResult,
    continuationFilePath,
    continuationMarker,
    parseContinuationMarker,
    parseContinuationFile,
    DEFAULT_MAX_CHECKPOINT_ITERATIONS,
    checkpointEscalationAction,
    checkpointIterationDecision,
    DEFAULT_CHECKPOINT_SOFT_LIMIT_MS,
    shouldSignalCheckpoint,
    CHECKPOINT_SIGNAL_MESSAGE,
    checkpointSignalMessage,
    watchdogFromSettings,
    DEFAULT_RUN_MAX_MS,
    CHECKPOINT_CONTINUATION_COMMENT_MARKER,
    continuationCommentBody,
    REVIEW_FINDING_CATEGORIES,
    REVIEW_FINDING_MARKER_RE,
    parseReviewFindingCategory,
    countReviewFindings,
    renderReviewFindingsSummary,
    REVIEW_FINDING_POLICY,
    addressReviewPolicyFor,
    REVIEW_FINDINGS_MARKER_PREFIX,
    REVIEW_FINDING_ID_PREFIX,
    reviewFindingsMarker,
    parseReviewFindingsRound,
    nextReviewFindingsRound,
    findReviewFindingsComment,
    parseReviewFindingId,
    parseReviewFindings,
    nextReviewFindingNumbers,
    assignReviewFindingIds,
    renderReviewFindingsComment,
    parseFindingReferences,
    resolveFindingAction,
    planAddressReview,
};
