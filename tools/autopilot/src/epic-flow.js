'use strict';
/**
 * epic-flow.js — EPIC 単位の確認（EPIC #2384 / #2385）の判断ロジック。純粋関数のみ。
 *
 * 人間が決めるのは最初の EPIC の設計だけにし、topic へのマージ直前まで AI のおすすめで進める。
 * そのための判断をここに集める（I/O は epic-merge.js / daemon.js / project.js）:
 *
 * - **EPIC の流れ**かどうか（PR の base が `topic/` のブランチ）: {@link isEpicFlowBase}
 * - **run の結果をどう反映するか**（review の Must の数で「マージ待ち / 直す / 止める」）: {@link resolveRunOutcome}
 * - **Must の直しは 3 回まで**: {@link mustFixPlan}
 * - **topic への自動マージ**（Must 0・CI 通過・コンフリクト無し）: {@link autoMergePlan}
 * - **EPIC の「決定待ち」まとめコメント**（daemon だけが書く）: {@link renderEpicDecisionsComment} ほか
 *
 * phases.js を require するが、phases.js からは require しない（循環させない）。phaseForItem は
 * ctx の `autoMerge` フラグ（{@link markAutoMergeContexts} が立てる）だけを見る。
 */

const zlib = require('node:zlib');
const {
    applyResult, keepSprintBacklogIntents, hitlDesireFromResult, isTrackerItem, isTaskItem, isHostOnlyItem, isCheckpointResult, isGateReleased,
    nextReviewFindingsRound,
    isAutopilotMarkerComment, escapeMarkers,
} = require('./phases');
const { MAX_DEFER_RUNS, isDeferrableHitl } = require('./deferral');
const { CONSULT_DECISION_KINDS, normalizeDecisionEvaluation, decisionEvaluationList } = require('./consultation');

/** EPIC の流れの base の接頭辞。topic へのマージは daemon、develop へは人間 */
const EPIC_FLOW_BASE_PREFIX = 'topic/';

/** Must の直し（address-review → review）の上限。超えたらその sub-issue だけ止めて EPIC の確認に載せる */
const MAX_MUST_FIX_ROUNDS = 3;

/**
 * 途中で 🙋 を出してよい理由（`hitlKind`）。これ以外の 🙋 は EPIC の流れでは出さない
 * （出てしまったら daemon が警告し、決定待ちに載せる）。
 * - `diverge`: 3 案以上に分かれる判断
 * - `must-exhausted`: 直しを 3 回しても Must が残る（daemon が自分で作る）
 * - `environment`: エラーで続けられない（認証・使用量・壊れた環境）
 * - `design`: EPIC そのものの設計（最初の discuss / decompose の承認）。EPIC の子では使わない
 * - `assist`: 人間のサポート・セッションでの共同作業を頼む（結果の `assist`・#3821）。AI のおすすめで
 *   進められる部分は先に進め、残りだけを頼む（その子だけが止まり、EPIC 全体は止めない）
 * - `behavior`: 指摘への直し・おすすめの案が、利用者から見える振る舞いを変える。入れずに止まり、質問で人間に聞く
 *   （#4281）。EPIC の子のレビューでは受け取らず、後続の EPIC の Issue にして続ける（#5391）
 * - `story`: 合意したストーリーが成り立たないと分かった（#5391）。レビューで人間に返してよい判断はこれだけ
 * - `security`: 秘密を読む・送るよう頼む文など、あやしい文を見つけた（#2901）。必ず人間に知らせる
 */
const HITL_KINDS = ['diverge', 'must-exhausted', 'environment', 'design', 'assist', 'behavior', 'story', 'security'];

/** EPIC の子で 🙋 を出さないフェーズ（設計の承認のあとは AI のおすすめで進める） */
const EPIC_CHILD_NO_HITL_PHASES = new Set(['triage', 'discuss', 'decompose', 'review']);

/** EPIC の子で 🙋 を出してよい hitlKind */
const EPIC_CHILD_ALLOWED_HITL = new Set(['diverge', 'must-exhausted', 'environment', 'assist', 'behavior', 'story', 'security']);

/**
 * 決定待ちの種類（結果ファイルの `decisions[].kind`）。
 * - `question`: review の Question で、仕様の選択が要るもの
 * - `not-adopted`: 採用しなかった指摘（見送り）
 * - `ai-decision`: 決まっていなかったことを AI のおすすめで決めた
 * - `two-way`: 2 案に分かれた。おすすめを topic へ、もう 1 案を別ブランチの draft PR にした
 * - `diverge`: 3 案以上に分かれた。その sub-issue だけ止めた（指揮役が決定ページを作る）
 * - `must-exhausted`: 3 回直しても Must が残った、または CI が落ちたまま（daemon が作る。`cause: 'ci'` で見分ける・#2720）
 * - `unexpected-hitl`: EPIC の子で出すはずのない 🙋 が出た（daemon が作る）
 * - `follow-up`: 入れずに後続の EPIC へ出した（#5391・記録）
 * - `as-agreed`: 合意のとおりなので直すものが無い。`basis` に受け入れ基準の番号など（#5391・記録）
 */
const DECISION_KINDS = ['question', 'not-adopted', 'ai-decision', 'two-way', 'diverge', 'must-exhausted', 'unexpected-hitl', 'follow-up', 'as-agreed'];

/** 決定待ちの表示名 */
const DECISION_KIND_LABELS = {
    question: '質問',
    'not-adopted': '採用しなかった指摘',
    'ai-decision': 'AI が決めたこと',
    'two-way': '2 案（別ブランチあり）',
    diverge: '3 案以上（止めています）',
    'must-exhausted': '直しが上限（止めています）',
    'unexpected-hitl': '想定外の確認（止めています）',
    'follow-up': '後続の EPIC へ出したもの',
    'as-agreed': '合意のとおり（直すものが無い）',
};

/** 止めている（人間の答えが要る）種類 */
const BLOCKING_DECISION_KINDS = new Set(['diverge', 'must-exhausted', 'unexpected-hitl']);

/** 記録だけの種類（人間の判断は要らない・#5391）。まとめコメントでは閉じた折りたたみに入れ、決定待ちの数に数えない */
const RECORD_DECISION_KINDS = new Set(['question', 'not-adopted', 'ai-decision', 'follow-up', 'as-agreed']);

/**
 * EPIC の「決定待ち」まとめコメントのマーカー（1 つだけ。書くのは daemon だけ）。探すときはこの接頭辞で
 * 見つける。書くときは `<!-- autopilot-epic-decisions count=N -->` にして、件数を
 * epic-summary.js の countEpicDecisions（EPIC の欄の「決定待ち」の数）が読めるようにする。
 */
const EPIC_DECISIONS_MARKER = '<!-- autopilot-epic-decisions';

/**
 * まとめコメントに埋める機械用データ（base64 の JSON。`-->` を含まないように）。
 * 長くなったら brotli で縮めて `br:` を付ける（#5335）。付いていないものは縮めていない JSON。
 */
const EPIC_DECISIONS_DATA_RE = /<!--\s*autopilot-epic-decisions-data:(br:)?([A-Za-z0-9+/=]*)\s*-->/;

/**
 * まとめコメントの本文の長さの上限（バイト・#5335）。GitHub の上限は 262,144 バイトと見ている（文書には無い。
 * 260,382 バイト・207,027 文字のコメントが書けている）。超えると書きこみが失敗するので、少し手前で短くする。
 */
const MAX_EPIC_DECISIONS_BYTES = 255000;

/** 縮めたデータを戻すときの上限（バイト）。壊れたデータでメモリを使い切らない */
const MAX_DECISIONS_DATA_BYTES = 32 * 1024 * 1024;

/**
 * まとめコメントに書けなかった決定待ちを、EPIC に別に残すコメントの目印（書くのは daemon だけ・#5335）。
 * {@link EPIC_DECISIONS_MARKER} で始めない（始めると、まとめコメントの重複とみなされて消される）。
 */
const UNSAVED_DECISIONS_MARKER = '<!-- autopilot-decisions-unsaved -->';

/**
 * 人間が 🙋 を外したところで、Must の直しの回数を数え直す印（PR の会話コメント。書くのは daemon だけ・#2721）。
 * `round=N` は、その時点までの review の round。round N を数え直しの 1 回目（まだ直していない）として数える。
 */
const FIX_RESET_MARKER = '<!-- autopilot-fix-reset';

const FIX_RESET_ROUND_RE = /<!--\s*autopilot-fix-reset\s+round=(\d+)\s*-->/;

/**
 * チェックが 0 件のまま、この時間がたったら「Actions が起動していないかも」と知らせる（#2838。
 * 2026-12-02 の GitHub の障害で、CI を 1 度も走らせずに topic へマージされた）
 */
const CI_NOT_STARTED_WARN_MS = 30 * 60 * 1000;

/**
 * PR の base が EPIC の流れ（topic への自動マージ・🙋 を 3 つだけ）か。
 * `autopilot-base:` で `topic/...` を指した Issue の PR が対象。develop（既定）は今までどおり人間。
 * @param {string|null|undefined} base
 * @param {string} [defaultBase]
 * @returns {boolean}
 */
function isEpicFlowBase(base, defaultBase = 'develop') {
    return typeof base === 'string' && base.startsWith(EPIC_FLOW_BASE_PREFIX) && base !== defaultBase;
}

/**
 * 2 案に分かれたとき、もう 1 案を置くブランチ名（`topic/<epic のブランチ>-alt-<番号>`）。
 * `<epic のブランチ>` は base（`topic/...`）から `topic/` を除いたもの。番号は sub-issue の番号。
 * @param {string} base 例 `topic/autopilot-redesign-2384`
 * @param {number} issue
 * @returns {string}
 */
function altBranchName(base, issue) {
    const stem = String(base || '').replace(/^topic\//, '');
    return `topic/${stem}-alt-${issue}`;
}

/**
 * review の結果（Must の残りと round）から、次にどうするかを決める。
 * - Must 0 → `merge`（topic への自動マージ待ち）
 * - Must あり・直しが 3 回未満 → `fix`（address-review が直す → review）
 * - Must あり・直しが 3 回 → `escalate`（その sub-issue だけ止める）
 * 直した回数は round - 1（review の 1 回目は直す前。直すたびに review が 1 回増える）。
 * @param {{mustCount: number, round?: number, maxFixes?: number}} p
 * @returns {'merge'|'fix'|'escalate'}
 */
function mustFixPlan({ mustCount, round = 1, maxFixes = MAX_MUST_FIX_ROUNDS }) {
    if (!(mustCount > 0)) return 'merge';
    const fixesDone = Math.max(0, (Number(round) || 1) - 1);
    return fixesDone < maxFixes ? 'fix' : 'escalate';
}

/**
 * worker の結果を Project の意図と 🙋 の希望に変える（EPIC の流れの上書き付き）。
 * EPIC の流れでない、または上書きの対象でない結果は従来どおり（{@link applyResult} /
 * {@link hitlDesireFromResult}）。
 *
 * EPIC の流れでの上書き:
 * - **review（done・`mustCount` あり）**: {@link mustFixPlan} の結果で
 *   `merge` = Review + 🙋 なし（daemon の自動マージ待ち）/ `fix` = In Progress + Addressing Comments +
 *   🙋 なし（address-review が直す）/ `escalate` = Blocked + 🙋（`escalation` を返す）
 * - **address-review の自動の直し**（着手前が In Progress + Addressing Comments）で done →
 *   In Progress + Self-Reviewing + 🙋 なし（もう一度 review）
 * - **checkpoint**（Awaiting Continuation）→ 🙋 なしで続きを自動で再開（反復上限は既存のまま）。
 *   トラッカーのリリース確認（phase=release-check）の checkpoint は、EPIC の流れでなくても同じ（#4353）
 * - **レビューの相談**（review と自動の直しの 🙋）→ 受け取らず `plan: 'defer'`（deferral.js が後続の EPIC の Issue にし、
 *   もう一度 review）。{@link MAX_DEFER_RUNS} 回続いたら止まる（#5391）
 * - **想定外の 🙋**（EPIC の子の triage / discuss / decompose / review で `hitlKind` が許可外）→
 *   🙋 は残す（安全側）が `warnings` に `unexpected-hitl` を足す（daemon が決定待ちに載せる）
 * @param {object} result 検証済み結果
 * @param {{epicFlow?: boolean, priorStatus?: string|null, priorAiStatus?: string|null, maxFixes?: number,
 *   fixBaseRound?: number, deferRuns?: number}} [ctx] `deferRuns` は後続へ回してやり直した回数。 `fixBaseRound` は数え直しの印の round（{@link fixResetRound}）
 * @returns {{intents: Array<{field:string,value:string|null}>, hitl: boolean,
 *   escalation: object|null, warnings: string[], plan: string|null}}
 */
function resolveRunOutcome(result, ctx = {}) {
    // 実作業の Blocked から戻った triage が Sprint Backlog を Backlog へ下げない（#3596・EPIC の流れに限らない）
    const intents = keepSprintBacklogIntents(applyResult(result), {
        phase: result && result.phase, priorStatus: ctx.priorStatus, priorAiStatus: ctx.priorAiStatus,
    });
    const base = { intents, hitl: hitlDesireFromResult(result), escalation: null, warnings: [], plan: null };
    // トラッカーのリリース確認の区切り（#4353）: トラッカー自身の base は develop なので EPIC の流れには
    // 入らないが、リリース確認の AI の回は人間を待たずに進める段なので、🙋 なしで続きを再開する
    // （反復の上限は checkpoint の後処理のまま）
    if (result && result.phase === 'release-check' && isCheckpointResult(result)) {
        return { ...base, plan: 'continue', hitl: false };
    }
    if (!result || !ctx.epicFlow) return base;
    const set = (pairs) => pairs.map(([field, value]) => ({ field, value }));
    if (result.phase === 'review' && result.signal === 'done' && Number.isInteger(result.mustCount)) {
        // 人間が 🙋 を外したあとの round だけで数える（#2721・{@link fixResetRound}）
        // 相談を後続へ回してやり直した分は、直しの回数に数えない（#5391）
        const round = Math.max(1, roundSinceReset(result.round, ctx.fixBaseRound) - (ctx.deferRuns || 0));
        const plan = mustFixPlan({ mustCount: result.mustCount, round, maxFixes: ctx.maxFixes });
        if (plan === 'merge') {
            return { ...base, plan, intents: set([['Status', 'Review'], ['AI Status', null]]), hitl: false };
        }
        if (plan === 'fix') {
            return { ...base, plan, intents: set([['Status', 'In Progress'], ['AI Status', 'Addressing Comments']]), hitl: false };
        }
        return {
            ...base,
            plan,
            intents: set([['Status', 'Blocked'], ['AI Status', null]]),
            hitl: true,
            escalation: { kind: 'must-exhausted', mustCount: result.mustCount, round },
        };
    }
    const autoFix = ctx.priorStatus === 'In Progress' && ctx.priorAiStatus === 'Addressing Comments';
    if (result.phase === 'address-review' && result.signal === 'done' && autoFix) {
        return { ...base, plan: 'review', intents: set([['Status', 'In Progress'], ['AI Status', 'Self-Reviewing']]), hitl: false };
    }
    if (isCheckpointResult(result)) {
        return { ...base, plan: 'continue', hitl: false };
    }
    if (isDeferrableHitl(result, { epicFlow: true, autoFix })) {
        // 直っていない Must は後続へ出さない（この PR で悪くなったものを、いまの動きとして通さない）。直しへ回す
        if (result.phase === 'review' && result.mustCount > 0 && Number.isInteger(result.round)) {
            return resolveRunOutcome({ ...result, signal: 'done' }, ctx);
        }
        if ((ctx.deferRuns || 0) >= MAX_DEFER_RUNS) return { ...base, warnings: ['unexpected-hitl'] };
        return { ...base, plan: 'defer', intents: set([['Status', 'In Progress'], ['AI Status', 'Self-Reviewing']]), hitl: false };
    }
    if (result.signal === 'hitl' && EPIC_CHILD_NO_HITL_PHASES.has(result.phase)
        && !EPIC_CHILD_ALLOWED_HITL.has(result.hitlKind)) {
        return { ...base, warnings: ['unexpected-hitl'] };
    }
    return base;
}

/**
 * 決定待ちの 1 件を正規化する（足りない issue / pr を補い、文字列を整える）。
 * `evaluation`（相談の評価・#5331）と `evaluationRequired`（{@link decisionsFromResult} の印）は、あるときだけ付ける。
 * @param {object} d 結果ファイルの decisions[] の 1 件
 * @param {{issue?: number, pr?: number|null}} [fill]
 * @returns {object|null} 不正なら null
 */
function normalizeDecision(d, fill = {}) {
    if (!d || typeof d !== 'object' || !DECISION_KINDS.includes(d.kind)) return null;
    const title = typeof d.title === 'string' ? d.title.trim() : '';
    if (!title) return null;
    const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    const int = (v) => (Number.isInteger(v) && v > 0 ? v : null);
    const evaluation = normalizeDecisionEvaluation(d.evaluation);
    return {
        kind: d.kind,
        issue: int(d.issue) || int(fill.issue),
        pr: int(d.pr) || int(fill.pr),
        ref: str(d.ref),
        title,
        recommendation: str(d.recommendation),
        alternatives: Array.isArray(d.alternatives) ? d.alternatives.map(str).filter(Boolean) : [],
        adopted: str(d.adopted),
        altPr: int(d.altPr),
        preview: str(d.preview),
        altPreview: str(d.altPreview),
        ...(int(d.followUp) ? { followUp: int(d.followUp) } : {}),
        ...(str(d.basis) ? { basis: str(d.basis) } : {}),
        ...(evaluation ? { evaluation } : {}),
        ...(d.evaluationRequired === true ? { evaluationRequired: true } : {}),
    };
}

/**
 * 結果ファイルの decisions を正規化して返す。人間が案を選ぶ種類には、評価が要る印 `evaluationRequired` を付ける（#5331）。
 * 印の無いもの（この検査より前に記録したもの）は、確認ページの下書きを止めない（進行中の EPIC を止めないため）。
 * @param {object} result
 * @param {{issue?: number, pr?: number|null}} [fill]
 * @returns {object[]}
 */
function decisionsFromResult(result, fill = {}) {
    if (!result || !Array.isArray(result.decisions)) return [];
    return result.decisions.map((d) => normalizeDecision(d, fill)).filter(Boolean)
        .map((d) => (CONSULT_DECISION_KINDS.includes(d.kind) ? { ...d, evaluationRequired: true } : d));
}

/**
 * 直しが上限に来た理由の一言（#2720）。CI だけが理由のとき（`cause: 'ci'`）は、Must ではなく
 * 落ちた CI の check の名前を書く（人間が見る所がレビューのまとめではなく CI になるため）。
 * @param {{mustCount?: number, round?: number, cause?: string, failedChecks?: string[]}} e
 * @returns {{fixes: number, ci: boolean, checks: string}} checks は `（`a`、`b`）` か空文字
 */
function exhaustedFacts(e) {
    const names = Array.isArray(e.failedChecks) ? e.failedChecks.filter((n) => typeof n === 'string' && n) : [];
    return {
        fixes: (Number(e.round) || 1) - 1,
        ci: e.cause === 'ci',
        checks: names.length ? `（${names.map((n) => `\`${n}\``).join('、')}）` : '',
    };
}

/**
 * daemon 自身が作る決定待ち（Must が残った・CI が落ちたまま・想定外の 🙋）。
 * @param {{kind: string, mustCount?: number, round?: number, reason?: string, cause?: string, failedChecks?: string[]}} e
 * @param {{issue: number, pr?: number|null}} where
 * @returns {object}
 */
function daemonDecision(e, where) {
    if (e.kind === 'must-exhausted') {
        const f = exhaustedFacts(e);
        if (f.ci) {
            return normalizeDecision({
                kind: 'must-exhausted',
                title: `${f.fixes} 回直しても CI が落ちたままです${f.checks}`,
                recommendation: 'PR の CI の落ちた check を見て、直し方を決めてください（レビューの指摘は残っていません。🙋 を外すと再開します）',
                alternatives: ['CI を流し直す（一時的な失敗のとき）', 'この sub-issue を見送る'],
            }, where);
        }
        return normalizeDecision({
            kind: 'must-exhausted',
            title: `${(Number(e.round) || 1) - 1} 回直しても Must が ${e.mustCount} 件残りました`,
            recommendation: 'PR のまとめコメントの Must を見て、直し方を決めてください（🙋 を外すと再開します）',
            alternatives: ['この sub-issue を見送る', '方針を変えて作り直す'],
        }, where);
    }
    return normalizeDecision({
        kind: 'unexpected-hitl',
        title: `EPIC の途中で確認が出ました: ${String(e.reason || '').slice(0, 200) || '(理由なし)'}`,
        recommendation: 'Issue のコメントを見て答え、🙋 を外してください',
    }, where);
}

/** 決定待ちの同一性（同じものを二重に載せない）。同じ Issue・種類・ID・題なら同じ */
function decisionKey(d) {
    return [d.issue || '', d.kind, d.ref || '', d.title].join('|');
}

/**
 * 既存の決定待ちに新しいものを足す（同じものは新しい内容で置きかえ、順番は保つ）。
 * @param {object[]} existing
 * @param {object[]} incoming
 * @returns {object[]}
 */
function mergeDecisionEntries(existing, incoming) {
    const out = [...(existing || [])];
    for (const d of incoming || []) {
        const k = decisionKey(d);
        const i = out.findIndex((x) => decisionKey(x) === k);
        if (i >= 0) out[i] = { ...out[i], ...d };
        else out.push(d);
    }
    return out;
}

/**
 * まとめコメントから機械用データ（決定待ちの配列）を読む。読めなければ空配列。
 * @param {string} body
 * @returns {object[]}
 */
function parseEpicDecisionsData(body) {
    const m = String(body || '').match(EPIC_DECISIONS_DATA_RE);
    if (!m) return [];
    try {
        const raw = Buffer.from(m[2], 'base64');
        const json = m[1] ? zlib.brotliDecompressSync(raw, { maxOutputLength: MAX_DECISIONS_DATA_BYTES }) : raw;
        const arr = JSON.parse(json.toString('utf8'));
        return Array.isArray(arr) ? arr.map((d) => normalizeDecision(d)).filter(Boolean) : [];
    } catch (_) {
        return [];
    }
}

/**
 * コメントの中から決定待ちのまとめコメントを探す（先頭の 1 件）。
 * @param {Array<{id: string|number, body?: string}>} comments
 * @returns {object|null}
 */
function findEpicDecisionsComment(comments) {
    return (comments || []).find((c) => c && /<!--\s*autopilot-epic-decisions(\s[^>]*)?-->/.test(String(c.body || ''))) || null;
}

/** 1 行に収める（改行を空白に） */
function oneLine(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
}

/** 決定待ち 1 件の読める文（`titleOnly` なら題の行だけ） */
function decisionLines(d, titleOnly = false) {
    const label = DECISION_KIND_LABELS[d.kind] || d.kind;
    const lines = [`- **[${label}]**${d.ref ? ` ${d.ref}` : ''} ${oneLine(d.title)}`];
    if (titleOnly) return lines;
    if (d.recommendation) lines.push(`  - AI の案: ${oneLine(d.recommendation)}`);
    if (d.alternatives.length) lines.push(`  - ほかの案: ${d.alternatives.map(oneLine).join(' ／ ')}`);
    if (d.followUp) lines.push(`  - 後続の Issue: #${d.followUp}`);
    if (d.basis) lines.push(`  - 根拠: ${oneLine(d.basis)}`);
    if (d.adopted) lines.push(`  - 入れたもの: ${oneLine(d.adopted)}`);
    for (const e of decisionEvaluationList(d.evaluation)) lines.push(`  - ${e.label}: ${oneLine(e.text)}`);
    const links = [];
    if (d.pr) links.push(`PR #${d.pr}`);
    if (d.altPr) links.push(`別案 #${d.altPr}（draft）`);
    if (d.preview) links.push(`プレビュー ${d.preview}`);
    if (d.altPreview) links.push(`別案のプレビュー ${d.altPreview}`);
    if (links.length && (d.kind === 'two-way' || d.altPr || d.preview)) lines.push(`  - ${links.join(' ／ ')}`);
    return lines;
}

/** 決定待ちを Issue ごとに並べた行。止めているものを先に出す（`isTitleOnly(d)` が真のものは題の行だけ） */
function decisionGroupLines(list, isTitleOnly = () => false) {
    const lines = [];
    const byIssue = new Map();
    for (const d of list) {
        const k = d.issue || 0;
        if (!byIssue.has(k)) byIssue.set(k, []);
        byIssue.get(k).push(d);
    }
    for (const [issue, ds] of byIssue) {
        const sorted = [...ds].sort((a, b) => Number(BLOCKING_DECISION_KINDS.has(b.kind)) - Number(BLOCKING_DECISION_KINDS.has(a.kind)));
        const prs = [...new Set(ds.map((d) => d.pr).filter(Boolean))];
        lines.push('', `### ${issue ? `#${issue}` : '（Issue 不明）'}${prs.length ? ` / PR ${prs.map((n) => `#${n}`).join(', ')}` : ''}`);
        for (const d of sorted) lines.push(...decisionLines(d, isTitleOnly(d)));
    }
    return lines.map(escapeMarkers);
}

/**
 * まとめコメントを短くする段（#5335）。上から試し、上限に収まった最初のものを使う。データはどの段でも全部残す。
 * 短いうちは縮めない（縮めたデータを読めない前の版の道具でも、そのまま読めるように）。
 */
const DECISION_BODY_STEPS = [
    { compress: false },
    { compress: true },
    { compress: true, isTitleOnly: (d) => d.kind === 'ai-decision', note: '「AI が決めたこと」は題だけにし、中身を省いて' },
    { compress: true, isTitleOnly: (d) => !BLOCKING_DECISION_KINDS.has(d.kind), note: '止めているもののほかは題だけにし、中身を省いて' },
    { compress: true, isShown: (d) => BLOCKING_DECISION_KINDS.has(d.kind), note: '止めているものだけを並べ、ほかを省いて' },
    { compress: true, isShown: (d) => BLOCKING_DECISION_KINDS.has(d.kind), isTitleOnly: () => true, note: '止めているものの題だけを並べ、ほかを省いて' },
    { compress: true, isShown: () => false, note: '件数だけにし、一覧を省いて' },
];

/** 決定待ちの配列を、コメントに埋める文字列にする（{@link EPIC_DECISIONS_DATA_RE} で読み戻す） */
function encodeDecisionsData(list, compress) {
    const json = Buffer.from(JSON.stringify(list), 'utf8');
    if (!compress) return json.toString('base64');
    const params = { [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT };
    return `br:${zlib.brotliCompressSync(json, { params }).toString('base64')}`;
}

/**
 * 決定待ちのまとめコメントの本文を作る。Issue ごとに並べ、止めているものを先に出す。
 * 上限（{@link MAX_EPIC_DECISIONS_BYTES}）に収まるまで {@link DECISION_BODY_STEPS} の順に短くする。
 * 番号（D<n>）はデータの並びで振るので、並びは変えない。
 * @param {object[]} entries 正規化済み
 * @returns {string}
 * @throws {Error} いちばん短くしても上限を超えるとき（黙って捨てない）
 */
function renderEpicDecisionsComment(entries) {
    const list = entries || [];
    const blocking = list.filter((d) => BLOCKING_DECISION_KINDS.has(d.kind)).length;
    const isRecord = (d) => RECORD_DECISION_KINDS.has(d.kind);
    const pending = list.filter((d) => !isRecord(d)).length;
    let compressed = null;
    let bytes = 0;
    for (const step of DECISION_BODY_STEPS) {
        if (step.compress && compressed === null) compressed = encodeDecisionsData(list, true);
        const shown = step.isShown ? list.filter(step.isShown) : list;
        const records = shown.filter(isRecord);
        const body = [
            `${EPIC_DECISIONS_MARKER} count=${list.length}${pending < list.length ? ` pending=${pending}` : ''} -->`,
            '## 決定待ち（autopilot がまとめています）',
            '',
            list.length
                ? `${pending} 件（止めているもの ${blocking} 件）。EPIC を develop へ出す前に、指揮役が決定ページにまとめて確認します。`
                : 'まだありません。',
            '',
            '> このコメントは daemon だけが書きます。答えはこの Issue に別のコメントで書いてください。',
            ...(step.note ? ['>', `> コメントの長さの上限に近いので、${step.note}います。全部の中身は、このコメントに埋めたデータにあります。`] : []),
            ...decisionGroupLines(shown.filter((d) => !isRecord(d)), step.isTitleOnly),
            ...(records.length ? ['', '<details>', `<summary>記録 ${records.length} 件（人間の判断は要りません）</summary>`,
                ...decisionGroupLines(records, step.isTitleOnly), '', '</details>'] : []),
            '',
            `<!-- autopilot-epic-decisions-data:${step.compress ? compressed : encodeDecisionsData(list, false)} -->`,
        ].join('\n');
        bytes = Buffer.byteLength(body);
        if (bytes <= MAX_EPIC_DECISIONS_BYTES) return body;
    }
    throw new Error(`決定待ち ${list.length} 件は、短くしても ${bytes} バイトで、コメントの長さの上限（${MAX_EPIC_DECISIONS_BYTES} バイト）を超える`);
}

/**
 * まとめコメントの次の本文を作る。足すものが無い・変わらないなら null（書かない）。
 * @param {object|null} existingComment {@link findEpicDecisionsComment} の結果
 * @param {object[]} incoming 足す決定待ち（正規化済み）
 * @returns {string|null}
 * @throws {Error} 前の分を読めないとき（新しい分だけで上書きして、前の分を消さない・#5335）と、上限を超えるとき
 */
function nextEpicDecisionsBody(existingComment, incoming) {
    if (!incoming || !incoming.length) return null;
    const prev = existingComment ? parseEpicDecisionsData(existingComment.body) : [];
    if (existingComment && !prev.length && /<!--\s*autopilot-epic-decisions\s+count=[1-9]/.test(String(existingComment.body || ''))) {
        throw new Error('決定待ちのまとめコメントのデータを読めないので、上書きしない');
    }
    const merged = mergeDecisionEntries(prev, incoming);
    const body = renderEpicDecisionsComment(merged);
    return existingComment && existingComment.body === body ? null : body;
}

/**
 * まとめコメントに書けなかった決定待ちを、EPIC に別に残すコメントの本文（#5335）。
 * @param {object[]} entries 書けなかった決定待ち（正規化済み）
 * @returns {string}
 */
function renderUnsavedDecisionsComment(entries) {
    const render = (isTitleOnly) => [
        UNSAVED_DECISIONS_MARKER,
        `## ⚠️ 決定待ち ${entries.length} 件を、まとめコメントに書けませんでした`,
        '',
        '次の決定待ちは「決定待ち」のまとめコメントに入っていません（確認ページの下書きにも出ません）。EPIC を確かめるときは、このコメントも見てください。',
        '書けなかった理由は daemon のログにあります。',
        ...(isTitleOnly ? ['長すぎるので、題だけを残します。'] : []),
        ...decisionGroupLines(entries, () => isTitleOnly),
    ].join('\n');
    const full = render(false);
    return Buffer.byteLength(full) <= MAX_EPIC_DECISIONS_BYTES ? full : render(true);
}

/**
 * Must が残って（または CI が落ちたままで）その sub-issue を止めたときに、sub-issue に残す説明コメント。
 * @param {{mustCount: number, round: number, cause?: string, failedChecks?: string[]}} e
 * @param {number|null} epic
 * @returns {string}
 */
function mustExhaustedBody(e, epic) {
    const f = exhaustedFacts(e);
    return [
        '<!-- autopilot-must-exhausted -->',
        f.ci
            ? `🛑 直しを ${f.fixes} 回しても CI が落ちたままです${f.checks}。レビューの指摘は残っていません。この sub-issue だけ止めます。`
            : `🛑 Must の直しを ${f.fixes} 回しても、Must が ${e.mustCount} 件残りました。この sub-issue だけ止めます。`,
        '',
        epic ? `EPIC #${epic} の「決定待ち」に載せました。` : 'EPIC が見つからなかったため、決定待ちには載せていません。',
        f.ci
            ? 'PR の CI の落ちた check を見て方針を決め、`🙋 HITL` を外すと address-review から再開します。'
            : 'PR のレビューのまとめコメントを見て方針を決め、`🙋 HITL` を外すと address-review から再開します。',
    ].join('\n');
}

/** CI の失敗とみなす conclusion / state */
const CI_FAILURE_STATES = new Set(['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR']);

/** statusCheckRollup の 1 件が StatusContext か（そうでなければ CheckRun） */
function isStatusContext(c) {
    return c.__typename === 'StatusContext' || Boolean(c.state && !c.status);
}

/** statusCheckRollup の 1 件が失敗か（CheckRun は COMPLETED かつ conclusion が失敗系、StatusContext は state が失敗系） */
function isFailedCheck(c) {
    if (isStatusContext(c)) return CI_FAILURE_STATES.has(String(c.state || '').toUpperCase());
    return String(c.status || '').toUpperCase() === 'COMPLETED' && CI_FAILURE_STATES.has(String(c.conclusion || '').toUpperCase());
}

/**
 * check の時刻（ms）。startedAt → completedAt → createdAt（GraphQL の StatusContext）の順に見る（#2712）。
 * gh は時刻の無いものを Go のゼロの時刻（`0001-01-01T00:00:00Z`）で返すので、1970 年より前は「無い」とみなす。
 * 時刻の項目（startedAt）はあるが値が無い・ゼロで、まだ終わっていない CheckRun（待ち行列にいる流し直し）は、
 * いちばん新しいとみなして Infinity を返す。それ以外で時刻が無ければ null（時刻を取っていない入力は従来どおり）。
 * @param {object} c
 * @returns {number|null}
 */
function checkTimeMs(c) {
    for (const v of [c.startedAt, c.completedAt, c.createdAt]) {
        const t = Date.parse(v || '');
        if (Number.isFinite(t) && t > 0) return t;
    }
    if (!isStatusContext(c) && Object.prototype.hasOwnProperty.call(c, 'startedAt')
        && String(c.status || '').toUpperCase() !== 'COMPLETED') return Infinity;
    return null;
}

/**
 * statusCheckRollup から、同じ check の古い run を外す（#2712）。
 * 流し直しや PR の開き直しで、同じ head に同じ check の run が 2 つ付くことがあり、
 * `gh pr view --json statusCheckRollup` は両方を返す。古い失敗を数えると、通っても「CI が落ちている」になる。
 * - CheckRun は workflow 名 + check 名、StatusContext は context 名でまとめ、時刻がいちばん新しいものだけを残す
 * - まだ始まっていない run（時刻が無い・ゼロの時刻）は、いちばん新しいとみなす（流し直しを待つ。{@link checkTimeMs}）
 * - まとまりの中に時刻のあるものが無ければ決めずに全部残す（従来どおり、落ちたものがあれば failure）
 * - 並びは元の順（残したものの位置）を保つ
 * @param {Array<object>} rollup
 * @returns {Array<object>}
 */
function latestChecks(rollup) {
    const list = Array.isArray(rollup) ? rollup.filter(Boolean) : [];
    const keyOf = (c) => (isStatusContext(c)
        ? `S\u0000${c.context || ''}`
        : `C\u0000${c.workflowName || ''}\u0000${c.name || ''}`);
    const best = new Map(); // key → {index, time}
    list.forEach((c, i) => {
        const t = checkTimeMs(c);
        if (t === null) return;
        const k = keyOf(c);
        const cur = best.get(k);
        if (!cur || t >= cur.time) best.set(k, { index: i, time: t });
    });
    return list.filter((c, i) => {
        const b = best.get(keyOf(c));
        return !b || b.index === i;
    });
}

/**
 * statusCheckRollup から、落ちた check の名前を出す（重複なし・#2720）。
 * CheckRun は `name`、StatusContext は `context`。名前が無いものは `(名前なし)`。
 * コメントでバッククォートに入れるので、名前の中のバッククォートは `'` にする。
 * @param {Array<object>} rollup
 * @returns {string[]}
 */
function failedCheckNames(rollup) {
    const list = latestChecks(rollup);
    const names = [];
    for (const c of list) {
        if (!isFailedCheck(c)) continue;
        const name = String((isStatusContext(c) ? c.context : c.name) || '').replace(/`/g, "'").trim() || '(名前なし)';
        if (!names.includes(name)) names.push(name);
    }
    return names;
}

/**
 * 自動マージの `fix`（CI の失敗・Request changes）が直しの上限に来たときの escalation（#2720）。
 * CI のときは Must ではないので mustCount を 0 にし、落ちた check の名前を持たせる。
 * @param {{cause?: string, failedChecks?: string[]}} plan {@link autoMergePlan} の結果
 * @param {number} round
 * @returns {{kind: 'must-exhausted', mustCount: number, round: number, cause?: 'ci', failedChecks?: string[]}}
 */
function fixExhaustedEscalation(plan, round) {
    if (plan && plan.cause === 'ci') {
        return { kind: 'must-exhausted', cause: 'ci', mustCount: 0, round, failedChecks: Array.isArray(plan.failedChecks) ? plan.failedChecks : [] };
    }
    return { kind: 'must-exhausted', mustCount: 1, round };
}

/**
 * statusCheckRollup（`gh pr view --json statusCheckRollup`）から CI の状態をまとめる。
 * - CheckRun: status が COMPLETED でなければ pending、conclusion が失敗系なら failure
 * - StatusContext: state が PENDING / EXPECTED なら pending、FAILURE / ERROR なら failure
 * - 同じ check の run が複数あれば、いちばん新しいものだけで判定する（{@link latestChecks}・#2712）
 * @param {Array<object>} rollup
 * @returns {'success'|'pending'|'failure'|'none'}
 */
function ciStateFromRollup(rollup) {
    const list = latestChecks(rollup);
    if (!list.length) return 'none';
    let pending = false;
    for (const c of list) {
        if (isFailedCheck(c)) return 'failure';
        if (isStatusContext(c)) {
            const s = String(c.state || '').toUpperCase();
            if (s === 'PENDING' || s === 'EXPECTED' || !s) pending = true;
            continue;
        }
        if (String(c.status || '').toUpperCase() !== 'COMPLETED') pending = true;
    }
    return pending ? 'pending' : 'success';
}

/**
 * topic 宛ての PR を自動でマージしてよいかを決める（Must 0 は呼び出し側の前提 = Review + 🙋 なし）。
 * @param {object} facts `gh pr view --json number,state,isDraft,baseRefName,mergeable,reviewDecision,statusCheckRollup,updatedAt`
 *   + 任意の `unhandledRequestedReviews`（daemon が selectRequestedReviews で数えたもの）
 *   + 任意の `unknownRequestedReviews`（書いた人の権限を確かめられない Request changes の数。あれば待つ・#2900）
 * @param {{nowMs?: number, warnMs?: number, defaultBase?: string}} [opts]
 * @returns {{action: 'merge'|'wait'|'conflict'|'fix'|'skip', reason: string, cause?: 'ci'|'review', failedChecks?: string[],
 *   ciNotStarted?: boolean}}
 *   `fix` のときは `cause`（CI の失敗か Request changes か）を付け、CI なら落ちた check の名前も付ける（#2720）。
 *   チェックが 0 件の `wait` には `ciNotStarted`（長く続いて知らせるときだけ true）を付ける
 */
function autoMergePlan(facts, opts = {}) {
    if (!facts) return { action: 'skip', reason: 'PR がありません' };
    if (facts.state && facts.state !== 'OPEN') return { action: 'skip', reason: `PR は ${facts.state}` };
    if (!isEpicFlowBase(facts.baseRefName, opts.defaultBase)) return { action: 'skip', reason: `base が topic ではありません（${facts.baseRefName}）` };
    // Request changes は「まだ対応していないもの」だけを見る（対応済みでも reviewDecision は
    // 人間が見直すまで CHANGES_REQUESTED のまま残るため）。数が無ければ reviewDecision で判断する。
    const pendingReviews = Number.isInteger(facts.unhandledRequestedReviews)
        ? facts.unhandledRequestedReviews
        : (facts.reviewDecision === 'CHANGES_REQUESTED' ? 1 : 0);
    if (pendingReviews > 0) return { action: 'fix', cause: 'review', reason: 'まだ対応していない Request changes があります' };
    // 書いた人の権限を確かめられない Request changes は、人間のものかもしれないので飛ばさずに待つ（#2900）
    if (facts.unknownRequestedReviews > 0) return { action: 'wait', reason: 'Request changes を書いた人の権限を確かめられません（取り直すまで待つ）' };
    if (facts.mergeable === 'CONFLICTING') return { action: 'conflict', reason: 'base とコンフリクトしています' };
    if (facts.isDraft) return { action: 'wait', reason: 'draft のまま（PR 投影が Ready にするのを待つ）' };
    if (facts.mergeable !== 'MERGEABLE') return { action: 'wait', reason: `mergeable を計算中（${facts.mergeable || '不明'}）` };
    const ci = ciStateFromRollup(facts.statusCheckRollup);
    if (ci === 'failure') {
        return { action: 'fix', cause: 'ci', reason: 'CI が落ちています', failedChecks: failedCheckNames(facts.statusCheckRollup) };
    }
    if (ci === 'pending') return { action: 'wait', reason: 'CI の結果待ち' };
    if (ci === 'none') {
        // repo-checks（Secrets, education content and rule paths）はパスで絞らずどの PR にも付くので、チェックが 0 件なのは Actions が起動していないとき
        // （GitHub の障害など）。CI を 1 度も走らせずにマージしないよう、チェックが付くまで待つ（#2838）
        const updated = Date.parse(facts.updatedAt || '') || 0;
        const warn = opts.warnMs == null ? CI_NOT_STARTED_WARN_MS : opts.warnMs;
        const ciNotStarted = opts.nowMs != null && opts.nowMs - updated >= warn;
        return {
            action: 'wait', ciNotStarted,
            reason: ciNotStarted
                ? `CI がまだ起動していません（${Math.round(warn / 60000)} 分以上。Actions が起動していないかもしれない。GitHub の状態を見る: https://www.githubstatus.com/）`
                : 'CI がまだ起動していません',
        };
    }
    return { action: 'merge', reason: 'CI 通過' };
}

/**
 * 自動マージの候補（Review・🙋 が外れている（Issue と PR の OR）・leaf・実行中でない・gate ctx で autoMerge が立っている）。
 * @param {object[]} items
 * @param {Set<number>} running
 * @param {object} contexts issue → gate ctx（{@link markAutoMergeContexts} 済み）
 * @returns {object[]}
 */
function selectAutoMergeCandidates(items, running, contexts = {}) {
    // 🙋 は Issue と PR の OR で見る（I2）。item.hitlLabel（Issue の面）だけを見ると、PR の 🙋 だけを
    // 外した解除で phaseForItem（autoMerge で null）と自動マージのどちらも動かなくなる（#2721）
    return (items || []).filter((it) => it && it.status === 'Review' && isGateReleased(it, contexts[it.issue] || {})
        && it.kind !== 'EPIC' && !isTrackerItem(it) && !isTaskItem(it) && !isHostOnlyItem(it)
        && !(running && running.has(it.issue))
        && contexts[it.issue] && contexts[it.issue].autoMerge && contexts[it.issue].pr);
}

/**
 * 人間が 🙋 を外したところか（純粋関数・#2721）。EPIC の流れでは Review + 🙋 なしが自動マージ待ちの
 * ふだんの形なので、「外れている」だけでは人間の解除と見分けられない。次のときだけ人間の解除とみなす:
 * - Review: 解除されていて（{@link isGateReleased}）、まだどちらかの面に 🙋 が残っている、または
 *   モニターの「答えて先へ進める」（`ctx.monitorReleased`）
 * - Blocked: 解除されている（Blocked はいつも 🙋 を付けるので、外れていれば人間が外した）
 * @param {object} item { status, hitlLabel }
 * @param {object} [ctx] gate ctx { hitlSignals, monitorReleased }
 * @returns {boolean}
 */
function isHumanRelease(item, ctx = {}) {
    if (!item || !isGateReleased(item, ctx)) return false;
    if (item.status === 'Blocked' || ctx.monitorReleased) return true;
    if (item.status !== 'Review') return false;
    const s = ctx.hitlSignals || {};
    return Boolean(item.hitlLabel || s.issueLabel === true || s.prLabel === true);
}

/**
 * 人間の解除を数え直しの対象にする item（topic 宛ての PR がある・Review / Blocked・{@link isHumanRelease}）。
 * @param {object[]} items
 * @param {object} contexts issue → gate ctx（{@link markAutoMergeContexts} 済み）
 * @returns {object[]}
 */
function selectHumanReleases(items, contexts = {}) {
    return (items || []).filter((it) => {
        const ctx = it && contexts[it.issue];
        return Boolean(ctx && ctx.autoMerge && ctx.pr && !isTaskItem(it) && isHumanRelease(it, ctx));
    });
}

/**
 * PR の会話コメントから、いちばん新しい数え直しの印の round を読む（純粋関数）。無ければ 0。
 * 印は autopilot の Bot が書いたものだけを数える（{@link isAutopilotMarkerComment}）。
 * @param {Array<{body?: string, user?: object}>} comments
 * @returns {number}
 */
function fixResetRound(comments) {
    let max = 0;
    for (const c of comments || []) {
        // 目印は autopilot の Bot が書いたものだけを信じる（#2900）
        if (!isAutopilotMarkerComment(c)) continue;
        const m = FIX_RESET_ROUND_RE.exec(c.body || '');
        if (m && Number(m[1]) > max) max = Number(m[1]);
    }
    return max;
}

/**
 * 数え直しの印のコメント本文（純粋関数）。
 * @param {number} round その時点までの review の round
 * @returns {string}
 */
function renderFixResetComment(round) {
    return [
        `${FIX_RESET_MARKER} round=${round} -->`,
        `🔁 人間が \`🙋 HITL\` を外したので、Must の直しの回数を数え直します（ここまでの review: ${round} 回）。`,
    ].join('\n');
}

/**
 * 数え直しの印を書くか（純粋関数・冪等）。review がまだ無い、またはいまの round で印を書いてあれば書かない。
 * @param {Array<{body?: string}>} comments PR の会話コメント
 * @returns {{action: 'post', round: number}|{action: 'skip'}}
 */
function fixResetPlan(comments) {
    const round = nextReviewFindingsRound(comments) - 1;
    if (round < 1 || fixResetRound(comments) >= round) return { action: 'skip' };
    return { action: 'post', round };
}

/**
 * 🙋 を Issue と PR の両方から外した人間の解除を、timeline から見つけて数え直しの round を返す（純粋関数・#2725）。
 * Review + 🙋 なしは自動マージ待ちのふだんの形なので、{@link isHumanRelease} では見分けられない。
 * いちばん新しい数え直しの印より後に人間が 🙋 を外していれば、そのとき（外した時刻まで）の review の round を返す。
 * 外したあとに進んだ直しは数えたままになり、外した時点で印を書いたのと同じ数え方になる。
 * 時刻（`createdAt`）の無いコメントは、印の時刻にも round にも使わない。
 * @param {Array<{body?:string, createdAt?:string}>} comments PR の会話コメント（信用する書き手のもの）
 * @param {Array<{at:number, human:boolean}>} unlabels Issue と PR の「🙋 を外した」（phases.js の normalizeHitlUnlabels）
 * @returns {number} 数え直しの印に書く round。数え直さないときは 0
 */
function fixResetRoundFromUnlabels(comments, unlabels) {
    const timed = (comments || []).filter((c) => c && Number.isFinite(Date.parse(c.createdAt || '')));
    let markerAt = -Infinity;
    for (const c of timed) {
        if (isAutopilotMarkerComment(c) && FIX_RESET_ROUND_RE.test(c.body || '')) markerAt = Math.max(markerAt, Date.parse(c.createdAt));
    }
    let releasedAt = -Infinity;
    for (const e of unlabels || []) {
        if (e && e.human && Number.isFinite(e.at) && e.at > markerAt && e.at > releasedAt) releasedAt = e.at;
    }
    if (!Number.isFinite(releasedAt)) return 0;
    const round = nextReviewFindingsRound(timed.filter((c) => Date.parse(c.createdAt) <= releasedAt)) - 1;
    if (round < 1 || round <= fixResetRound(comments)) return 0;
    return round;
}

/**
 * 数え直したあとの round（1 から）。直した回数は {@link mustFixPlan} がこれから数える。
 * 印の round は、人間の答えのあとまだ直していない 1 回目にあたる（印の round の次の review は 2 回目）。
 * こうすると数え直したあとも、直せる回数は最初と同じ {@link MAX_MUST_FIX_ROUNDS} 回になる。
 * @param {number} round review の round（いちばん新しいもの）
 * @param {number} [base] 数え直しの印の round（{@link fixResetRound}）。0 は印が無い
 * @returns {number}
 */
function roundSinceReset(round, base = 0) {
    const r = Number(round) || 1;
    const b = Number(base) || 0;
    return Math.max(1, b > 0 ? r - b + 1 : r);
}

/**
 * gate ctx（`project.getGateContext` の結果）に `autoMerge` を立てる。PR の base が topic の
 * ものだけ。phaseForItem は Review + 🙋 なし + autoMerge のとき address-review を起動しない
 * （daemon の自動マージを待つ）。
 * @param {object} contexts issue → ctx（in place で更新して返す）
 * @param {string} [defaultBase]
 * @returns {object}
 */
function markAutoMergeContexts(contexts, defaultBase = 'develop') {
    for (const ctx of Object.values(contexts || {})) {
        if (ctx && isEpicFlowBase(ctx.prBase, defaultBase)) ctx.autoMerge = true;
    }
    return contexts;
}

module.exports = {
    EPIC_FLOW_BASE_PREFIX, MAX_MUST_FIX_ROUNDS, HITL_KINDS, EPIC_CHILD_NO_HITL_PHASES, EPIC_CHILD_ALLOWED_HITL,
    DECISION_KINDS, DECISION_KIND_LABELS, BLOCKING_DECISION_KINDS, EPIC_DECISIONS_MARKER, EPIC_DECISIONS_DATA_RE,
    CI_NOT_STARTED_WARN_MS, FIX_RESET_MARKER,
    isEpicFlowBase, altBranchName, mustFixPlan, resolveRunOutcome,
    normalizeDecision, decisionsFromResult, daemonDecision, decisionKey, mergeDecisionEntries,
    parseEpicDecisionsData, findEpicDecisionsComment, renderEpicDecisionsComment, nextEpicDecisionsBody,
    MAX_EPIC_DECISIONS_BYTES, UNSAVED_DECISIONS_MARKER, renderUnsavedDecisionsComment,
    mustExhaustedBody, failedCheckNames, fixExhaustedEscalation, latestChecks, ciStateFromRollup, autoMergePlan, selectAutoMergeCandidates, markAutoMergeContexts,
    isHumanRelease, selectHumanReleases, fixResetRound, renderFixResetComment, fixResetPlan, roundSinceReset, fixResetRoundFromUnlabels,
};
