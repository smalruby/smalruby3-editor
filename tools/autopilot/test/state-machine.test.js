'use strict';
/**
 * state-machine.test.js — 状態遷移の網羅テスト（docs/autopilot/state-machine.md と対）。
 *
 * Status × AI Status × HITL × Kind × 解除シグナルの全組み合わせを列挙し、
 * 「出口の無い状態（固着）」が存在しないことを機械的に担保する。
 * 状態・トリガーを増減したら state-machine.md と本テストの期待値を両方更新すること。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const {
    phaseForItem,
    HOST_ONLY_LABEL,
    isGateReleased,
    isStuckCandidate,
    selectStalledInFlightItems,
    IN_FLIGHT_WORK_PHASE_BY_AI_STATUS,
    applyResult,
    applyIntentsToItem,
    hitlDesireFromResult,
    selectClosedToReconcile,
    excludeClosedItems,
    closedRunIntents,
    selectActionable,
    selectMergeCandidates,
    mergeProgressionIntents,
    TERMINAL_STATUSES,
    TRACKING_LABEL,
    keepSprintBacklogIntents,
    startEpicChildIntents,
    mayStartEpicChild,
    checkpointEscalationAction,
    isActionable,
    isGateItem,
    isTrackerItem,
    selectPrSyncCandidates,
    selectHitlActivityTargets,
    needsDodHandoff,
    humanWaitReason,
    planDelegate,
    selectTaskIssueItems,
} = require('../src/phases');
const { taskStepPlan, TASK_STATES } = require('../src/task-issues');
const { resolveRunOutcome, selectAutoMergeCandidates, selectHumanReleases } = require('../src/epic-flow');
const { selectTopicConflictWatch } = require('../src/epic-pr');
const { selectReleaseCheckEntries } = require('../src/release-check');

/**
 * In Progress のとき dispatch のみが設定する実作業系 AI Status（#995）。これらに HITL が
 * 付いていても「人間の番」ではなく異常終了の残渣なので、human-resting とはみなさず
 * worker 不在時に必ず再開の出口を持たねばならない（whitelist で誤魔化さない）。
 */
const IN_FLIGHT_WORK_AI_STATUSES = new Set(Object.keys(IN_FLIGHT_WORK_PHASE_BY_AI_STATUS));

/** Project の Status 全列（New Item は No Status の内部表現） */
const STATUSES = [
    'New Item', 'Backlog', 'Sprint Backlog', 'In Progress', 'Blocked',
    'Review', 'DoD', 'Close', 'Done', 'Icebox',
];

/** AI Status 全値 + 空 */
const AI_STATUSES = [
    null, 'Triaging', 'Discussing', 'Understanding', 'Decomposing', 'EPIC Decomposed',
    'Implementing', 'Creating PR', 'Self-Reviewing', 'Addressing Comments', 'Resolving Conflicts', 'Running DoD',
    'Awaiting Continuation', 'Release Check',
];

const KINDS = ['Issue', 'EPIC'];

/** Kind の全値 + 空（未設定）。Task（タスクの Issue・#4642）はどのフェーズの対象でもない */
const ALL_KINDS = [...KINDS, null, 'Task'];

/**
 * 「人間が Status を動かす（またはキューに乗せる）ことが正当な出口」の状態。
 * ここに載る状態は autopilot が自発的に触らないことが仕様（ドキュメント表 #5/#19/#20）。
 * ★ autopilot が item を「人間の番」として置くゲート状態（Review/DoD/Blocked/Discussing）を
 *   ここに載せてはならない — ゲートは解除で必ず動く必要がある（不変条件 I2/I3）。
 */
function isHumanDrivenResting(item) {
    // Kind=Task（#4642・表の #25）: autopilot はどの Status でも触らない。出口は人間（閉じる・Status / Kind を変える）
    if (item.kind === 'Task') return true;
    const status = item.status || 'New Item';
    // 終端・保留は人間のみが動かす
    if (TERMINAL_STATUSES.has(status) || status === 'Icebox') return true;
    // Backlog（Discussing 以外）は「やると決めたがキュー前」= 人間が Sprint Backlog へ動かす
    if (status === 'Backlog' && item.aiStatus !== 'Discussing') return true;
    // In Progress のうち人間駆動が正当なのは、AI Status 空（人間が手で置いた・#19）と
    // EPIC Decomposed（トラッカーの resting・#16）だけ。AI 作業中マーカー付きは
    // run 所有 or stuck 検知（→ Blocked）で必ず出口がある（下の hasDaemonExit）。
    if (status === 'In Progress' && (!item.aiStatus || item.aiStatus === 'EPIC Decomposed')) return true;
    // 🙋 HITL 付きの In Progress は原則人間の番（#915）。decompose/triage の提案 HITL のように
    // Status/AI Status を動かさず待つ設計は他にも増えうるので、個別の AI Status を列挙せず
    // 汎用的に扱う。実際に解除で再開できるかは、解除できる具体的な状態（Decomposing/Triaging 等）
    // について 'phase'/'phase-after-label-release' 側で別途検証する。
    // ★ ただし**実作業系 AI Status**（#995）は例外: これらは dispatch のみが設定する in-flight
    //   マーカーで、HITL が付いていても「人間の番」ではなく異常終了の残渣（例 #972: Blocked
    //   マーキングの一時失敗で In Progress のまま 🙋 だけ付いた）。human-resting として逃がすと
    //   whitelist で出口なしを誤魔化すことになるので、必ず daemon の再開出口を要求する（下参照）。
    if (status === 'In Progress' && item.hitlLabel && !IN_FLIGHT_WORK_AI_STATUSES.has(item.aiStatus)) return true;
    return false;
}

/**
 * daemon tick ステップが**人間の追加操作なしに**出口になる状態か。
 * merge-progression / closed-reconcile は「人間が merge / close する」H トリガーの後処理なので
 * ここに数えない（数えると全非終端状態に出口があることになり、テストが無意味になる）。
 */
function hasDaemonExit(item) {
    // stuck 検知（In Progress + AI 作業中 + run 無し → Blocked + HITL）
    if (isStuckCandidate(item)) return true;
    // ストール復帰（#995）: In Progress + 実作業系 AI Status で worker が不在なら
    // 対応フェーズへ再ディスパッチする（HITL 残渣も含む）。live 空 = worker 不在で判定。
    if (selectStalledInFlightItems([item], new Set()).length > 0) return true;
    return false;
}

test('I1: 全状態に出口がある（固着状態が存在しない）', () => {
    const stuck = [];
    for (const status of STATUSES) {
        for (const aiStatus of AI_STATUSES) {
            for (const kind of ALL_KINDS) {
                for (const hitl of [false, true]) {
                    const item = {
                        issue: 1, status, aiStatus, kind, hitlLabel: hitl, labels: [], assignees: [],
                    };
                    const exits = [];
                    // A: autopilot フェーズ（現状のまま / ラベル解除後）
                    if (phaseForItem(item, {})) exits.push('phase');
                    if (phaseForItem({ ...item, hitlLabel: false }, {})) exits.push('phase-after-label-release');
                    // D: daemon tick ステップ
                    if (hasDaemonExit(item)) exits.push('daemon');
                    // H: 人間の Status 移動が正当な出口の状態
                    if (isHumanDrivenResting(item)) exits.push('human');
                    if (exits.length === 0) {
                        stuck.push(`status=${status} aiStatus=${aiStatus} kind=${kind} hitl=${hitl}`);
                    }
                }
            }
        }
    }
    assert.deepEqual(stuck, [], `出口の無い状態（固着）が見つかった:\n  ${stuck.join('\n  ')}`);
});

test('I1(release-check): 🧭 トラッカーの Release Check は 🙋 を外すと release-check へ進む（#2430）', () => {
    for (const kind of KINDS) {
        const item = { issue: 1, status: 'In Progress', aiStatus: 'Release Check', kind, hitlLabel: true, labels: [TRACKING_LABEL] };
        assert.equal(phaseForItem(item, {}), null, '🙋 の間は人間の番');
        assert.equal(phaseForItem({ ...item, hitlLabel: false }, {}), 'release-check');
        assert.equal(isStuckCandidate({ ...item, hitlLabel: false }), false);
        // トラッカーでない item に Release Check が残ったら、stuck 検知（→ Blocked）が出口になる
        assert.equal(isStuckCandidate({ ...item, hitlLabel: false, labels: [] }), true);
        // ほかの Status の Release Check は従来どおり（トラッカーは closed-reconcile が出口）
        assert.equal(phaseForItem({ ...item, status: 'Review', hitlLabel: false }, {}), null);
    }
});

test('I1(checkpoint): 反復上限のエスカレーションは、🧭 トラッカーなら出口のある 🙋 待ち、ほかは Blocked（#4451）', () => {
    for (const kind of KINDS) {
        const tracker = { issue: 1, status: 'In Progress', aiStatus: 'Awaiting Continuation', kind, hitlLabel: false, labels: [TRACKING_LABEL] };
        assert.equal(checkpointEscalationAction(tracker), 'tracker-hitl');
        // エスカレーションのあとの形（Awaiting Continuation + 🙋）は、🙋 を外すと release-check に戻る
        const escalated = { ...tracker, hitlLabel: true };
        assert.equal(phaseForItem(escalated, {}), null);
        assert.equal(phaseForItem({ ...escalated, hitlLabel: false }, {}), 'release-check');
        assert.equal(isStuckCandidate(escalated), false);
        // トラッカーの Blocked は phaseForItem が null を返し、🙋 を外しても出口が無いので使わない
        assert.equal(phaseForItem({ ...tracker, status: 'Blocked', hitlLabel: false }, {}), null);
        // トラッカーでない item は従来どおり Blocked（🙋 を外すと address-review / triage）
        assert.equal(checkpointEscalationAction({ ...tracker, labels: [] }), 'blocked');
    }
});

test('I1(release-check): 🧭 トラッカーの継続待ち（Awaiting Continuation）は 🙋 が無ければ release-check へ戻る（#4446）', () => {
    for (const kind of KINDS) {
        for (const hitl of [false, true]) {
            const item = {
                issue: 1, status: 'In Progress', aiStatus: 'Awaiting Continuation', kind, hitlLabel: hitl, labels: [TRACKING_LABEL],
            };
            const exits = [];
            if (phaseForItem(item, {})) exits.push('phase');
            if (phaseForItem({ ...item, hitlLabel: false }, {})) exits.push('phase-after-label-release');
            if (hasDaemonExit(item)) exits.push('daemon');
            assert.notDeepEqual(exits, [], `kind=${kind} hitl=${hitl}: 出口が無い`);
        }
        const item = { issue: 1, status: 'In Progress', aiStatus: 'Awaiting Continuation', kind, hitlLabel: false, labels: [TRACKING_LABEL] };
        // continuation ファイルが読めない（元のフェーズが分からない）ときも release-check（トラッカーの唯一の段）
        assert.equal(phaseForItem(item, {}), 'release-check');
        assert.equal(phaseForItem(item, { continuation: { phase: 'release-check' } }), 'release-check');
        // 古い continuation ファイル（分解の前の decompose・implement）の phase は信じない
        assert.equal(phaseForItem(item, { continuation: { phase: 'decompose' } }), 'release-check');
        assert.equal(phaseForItem(item, { continuation: { phase: 'implement' } }), 'release-check');
        // 🙋 の間は人間の番（解除・モニターの「答えて先へ進める」で開く）
        assert.equal(phaseForItem({ ...item, hitlLabel: true }, {}), null);
        assert.equal(phaseForItem({ ...item, hitlLabel: true }, { monitorReleased: true }), 'release-check');
        // 継続待ちは stuck ではない（Blocked へ回さない）
        assert.equal(isStuckCandidate(item), false);
    }
});

test('I2(release-check): 子が残る EPIC Decomposed のトラッカーは 🙋 を外しても動かない（PR のレビューはリリース確認で受ける・#2459）', () => {
    // 合図はトラッカーの 🙋 だけで、Release Check に入るまでは何もしない。子が残っているあいだに人間が
    // topic → develop の PR に書いたレビューは、目印で未対応だけを選ぶので、リリース確認の結果を受ける段で取りこぼさない
    const item = { issue: 1, status: 'In Progress', aiStatus: 'EPIC Decomposed', kind: 'EPIC', hitlLabel: false, labels: [TRACKING_LABEL] };
    assert.equal(phaseForItem(item, {}), null);
    assert.equal(phaseForItem({ ...item, hitlLabel: true }, {}), null);
    assert.equal(phaseForItem({ ...item, aiStatus: 'Release Check' }, {}), 'release-check');
});

test('I1(tracker): 🧭 tracking 付きも merge/close 整合という出口を持つ', () => {
    for (const status of STATUSES) {
        if (TERMINAL_STATUSES.has(status)) continue;
        const item = { issue: 1, status, kind: 'EPIC', hitlLabel: false, labels: [TRACKING_LABEL] };
        // フェーズ対象外だが、closed-reconcile（人間の close / 統合 PR merge）が必ず出口になる
        assert.equal(phaseForItem(item, {}), null);
        assert.ok(
            selectClosedToReconcile([item], new Set([1])).length > 0,
            `tracker の ${status} に closed-reconcile の出口が無い`,
        );
    }
});

/**
 * 遷移表 #17（PR merge → D: merge-progression → Close）の対象 Status。PR が出た後の非終端
 * （In Progress / Blocked / Review / DoD）。PR 前（New Item / Backlog / Sprint Backlog）・
 * 終端（Close / Done）・保留（Icebox）は対象外。state-machine.md の #17 と対で維持する。
 */
const MERGE_PROGRESSION_STATUSES = new Set(['In Progress', 'Blocked', 'Review', 'DoD']);

test('#17: PR 後の非終端 leaf は 🙋・AI Status を問わず merge で Close に進む（#1351）', () => {
    for (const status of STATUSES) {
        for (const aiStatus of AI_STATUSES) {
            for (const kind of KINDS) {
                for (const hitl of [false, true]) {
                    const item = { issue: 1, status, aiStatus, kind, hitlLabel: hitl, labels: [] };
                    const candidate = selectMergeCandidates([item]).length > 0;
                    const expected = kind === 'Issue' && MERGE_PROGRESSION_STATUSES.has(status);
                    const label = `status=${status} aiStatus=${aiStatus} kind=${kind} hitl=${hitl}`;
                    assert.equal(candidate, expected, label);
                    if (!expected) continue;
                    const m = Object.fromEntries(mergeProgressionIntents(item, true).map((i) => [i.field, i.value]));
                    assert.equal(m.Status, 'Close', label);
                    // 🙋 は Project 意図に含めない（face sync が外す・#813）
                    assert.ok(!('HITL' in m), label);
                }
            }
        }
    }
});

test('#17: 🧭 tracking はどの Status でも merge-progression の対象外', () => {
    for (const status of STATUSES) {
        for (const kind of KINDS) {
            const item = { issue: 1, status, kind, hitlLabel: true, labels: [TRACKING_LABEL] };
            assert.deepEqual(selectMergeCandidates([item]), [], `status=${status} kind=${kind}`);
        }
    }
});

// ゲート = autopilot が「人間の番」として item を置く状態（+ HITL）。
// これらは 🙋 ラベル（Issue か PR のどちらか）を外すと必ず解除され、解除後の遷移先が非 null。
// コメント・Request changes だけでは解除されない（人間が気軽にコメントできるように）。
const GATES = [
    { name: 'Review', item: { issue: 1, status: 'Review', hitlLabel: true, kind: 'Issue', labels: [] }, expect: 'address-review' },
    { name: 'DoD', item: { issue: 1, status: 'DoD', hitlLabel: true, kind: 'Issue', labels: [] }, expect: 'address-review' },
    { name: 'Blocked(PRあり)', item: { issue: 1, status: 'Blocked', hitlLabel: true, kind: 'Issue', labels: [] }, ctx: { pr: 100 }, expect: 'address-review' },
    { name: 'Blocked(PRなし)', item: { issue: 1, status: 'Blocked', hitlLabel: true, kind: 'Issue', labels: [] }, expect: 'triage' },
    { name: 'Discussing(Backlog)', item: { issue: 1, status: 'Backlog', aiStatus: 'Discussing', hitlLabel: true, kind: 'Issue', labels: [] }, expect: 'discuss' },
    { name: 'Discussing(New Item)', item: { issue: 1, status: 'New Item', aiStatus: 'Discussing', hitlLabel: true, kind: 'Issue', labels: [] }, expect: 'discuss' },
    // 協調的チェックポイント（EPIC #906）: 元フェーズ不明時は implement にフォールバック
    { name: 'Awaiting Continuation', item: { issue: 1, status: 'In Progress', aiStatus: 'Awaiting Continuation', hitlLabel: true, kind: 'Issue', labels: [] }, expect: 'implement' },
];

test('I2/I3: 人間ゲートは 🙋 を外すと必ず解除され、遷移先が定義される', () => {
    for (const g of GATES) {
        const ctx = g.ctx || {};
        // 待ち状態（解除前）は動かない
        assert.equal(phaseForItem(g.item, ctx), null, `${g.name}: 解除前に動いてはいけない`);
        // (a) Issue ラベル解除
        assert.equal(
            phaseForItem({ ...g.item, hitlLabel: false }, ctx), g.expect,
            `${g.name}: ラベル解除で ${g.expect} に遷移すべき`,
        );
        // (b) PR 側ラベルだけ外す（OR セマンティクス）
        assert.equal(
            phaseForItem(g.item, { ...ctx, hitlSignals: { issueLabel: true, prLabel: false } }), g.expect,
            `${g.name}: PR ラベル解除（OR）で ${g.expect} に遷移すべき`,
        );
    }
});

test('#12a: 画面を撮る前の DoD（AI Status=Running DoD・🙋 なし）は verify へ。人間が 🙋 を外した DoD は、いままでどおり address-review（#6118）', () => {
    const dod = { issue: 1, status: 'DoD', kind: 'Issue', labels: [], hitlLabel: false };
    assert.equal(phaseForItem({ ...dod, aiStatus: 'Running DoD' }, {}), 'verify');
    assert.equal(phaseForItem({ ...dod, aiStatus: null }, {}), 'address-review');
    // 撮り終えると印が消えて 🙋 が付く。その 🙋 を外すと差し戻し
    const after = applyIntentsToItem({ ...dod, aiStatus: 'Running DoD' }, applyResult({ phase: 'verify', signal: 'done', nextStatus: 'DoD', nextAiStatus: null, hitl: true }));
    assert.deepEqual([after.status, after.aiStatus], ['DoD', null]);
    // 🙋 が付いているあいだは動かない。Review では、印があっても差し戻し
    assert.equal(phaseForItem({ ...dod, aiStatus: 'Running DoD', hitlLabel: true }, {}), null);
    assert.equal(phaseForItem({ ...dod, status: 'Review', aiStatus: 'Running DoD' }, {}), 'address-review');
    // 撮る前は、ホストへの引き継ぎを書かない。手で DoD にしたものには、いままでどおり書く
    assert.equal(needsDodHandoff({ ...dod, aiStatus: 'Running DoD' }, { hasPr: true }), false);
    assert.equal(needsDodHandoff({ ...dod, hitlLabel: true }, { hasPr: true }), true);
});

test('I2/I3: コメント・Request changes だけではゲートを開かない（ラベルが残っている限り待つ）', () => {
    for (const g of GATES) {
        const labeled = { ...(g.ctx || {}), hitlSignals: { issueLabel: true, prLabel: true } };
        assert.equal(
            phaseForItem(g.item, { ...labeled, humanSpokeLast: true, unhandledChangesRequested: true }), null,
            `${g.name}: 🙋 が残っている間は人間の発言やレビューで動いてはいけない`,
        );
    }
});

test('isGateReleased: Issue / PR の 🙋 ラベルのどちらかを外したときだけ', () => {
    const item = { hitlLabel: true };
    assert.equal(isGateReleased(item, {}), false);
    assert.equal(isGateReleased({ hitlLabel: false }, {}), true);
    assert.equal(isGateReleased(item, { hitlSignals: { issueLabel: true, prLabel: false } }), true);
    assert.equal(isGateReleased(item, { hitlSignals: { issueLabel: false, prLabel: true } }), true);
    assert.equal(isGateReleased(item, { hitlSignals: { issueLabel: true, prLabel: true } }), false);
    assert.equal(isGateReleased(item, { humanSpokeLast: true, unhandledChangesRequested: true }), false);
});

// U1: モニターの「答えて先へ進める」（人間の明示操作）を受けて daemon が 🙋 を外したら、ラベルの
// 読み直しが遅れていても（hitlLabel=true のまま）ゲートは開く。「メモだけ保存」は合図を立てない。
test('I2/I3(U1): モニターの「答えて先へ進める」で daemon が 🙋 を外すと、どのゲートも解除される', () => {
    for (const g of GATES) {
        const ctx = { ...(g.ctx || {}), hitlSignals: { issueLabel: true, prLabel: true } };
        assert.equal(phaseForItem(g.item, ctx), null, `${g.name}: 合図なしでは動かない`);
        assert.equal(phaseForItem(g.item, { ...ctx, monitorReleased: true }), g.expect, `${g.name}: 答えて先へ進めると ${g.expect}`);
    }
    // 提案系の HITL（Status を動かさず待つ）と、一時停止の Sprint Backlog + 🙋 も同じ
    const more = [
        [{ status: 'In Progress', aiStatus: 'Triaging', hitlLabel: true, kind: 'Issue' }, 'triage'],
        [{ status: 'In Progress', aiStatus: 'Decomposing', hitlLabel: true, kind: 'EPIC' }, 'decompose'],
        [{ status: 'Sprint Backlog', hitlLabel: true, kind: 'Issue' }, 'implement'],
    ];
    for (const [item, expect] of more) {
        assert.equal(phaseForItem({ issue: 1, labels: [], ...item }, {}), null);
        assert.equal(phaseForItem({ issue: 1, labels: [], ...item }, { monitorReleased: true }), expect);
    }
    assert.equal(isGateReleased({ hitlLabel: true }, { monitorReleased: true }), true);
    assert.equal(isGateReleased({ hitlLabel: true }, { monitorReleased: false }), false);
});

test('I4: hitl 提案は Status を Icebox/Close へ動かさない（プロンプト規約の静的検査）', () => {
    // プロンプト本文に「nextStatus":"Icebox"」「nextStatus":"Close"」の hitl 例が無いこと。
    // （Icebox への遷移は人間の確定操作のみ。提案段階で動かすと出口の無い状態に固着する）
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, '..', 'prompts');
    for (const f of fs.readdirSync(dir, { recursive: true }).filter((x) => x.endsWith('.md'))) {
        const body = fs.readFileSync(path.join(dir, f), 'utf8');
        assert.ok(
            !/"nextStatus"\s*:\s*"(Icebox|Close|Done)"/.test(body),
            `${f}: hitl 提案で Status を退避系（Icebox/Close/Done）へ動かす例が残っている`,
        );
    }
});

test('#2540: GitHub で閉じた非終端 item は、どの状態でも dispatch されず closed 整合で Close へ進む', () => {
    for (const status of STATUSES) {
        if (TERMINAL_STATUSES.has(status)) continue;
        for (const aiStatus of AI_STATUSES) {
            for (const hitlLabel of [false, true]) {
                for (const kind of KINDS) {
                    const item = {
                        issue: 1, status: status === 'New Item' ? null : status, aiStatus, hitlLabel, kind,
                        assignees: ['me'], labels: [],
                    };
                    const closed = new Set([1]);
                    const open = excludeClosedItems([item], closed);
                    const label = `${status}/${aiStatus}/${hitlLabel}/${kind}`;
                    assert.deepEqual(selectActionable(open, { limit: Infinity, assignee: 'me' }), [], label);
                    assert.deepEqual(selectStalledInFlightItems(open, new Set()), [], label);
                    assert.equal(selectClosedToReconcile([item], closed).length, 1, label);
                }
            }
        }
    }
});

test('#2540: フェーズが Issue を閉じて done で終えたら、nextStatus を問わず Status=Close・AI Status 空', () => {
    for (const nextStatus of [undefined, null, 'Backlog', 'In Progress']) {
        const result = { issue: 1, phase: 'triage', signal: 'done', summary: 's', nextStatus, nextAiStatus: null };
        const after = applyIntentsToItem({ issue: 1, status: null, aiStatus: 'Triaging' },
            closedRunIntents(applyResult(result), { signal: 'done', closed: true }));
        assert.equal(after.status, 'Close', String(nextStatus));
        assert.equal(after.aiStatus, null, String(nextStatus));
        assert.equal(phaseForItem(after), null, String(nextStatus));
    }
});

test('ホストで続ける印の付いた Issue は、どの状態でも・🙋 を外しても拾わない（出口は人間が閉じる・印を外す）', () => {
    for (const status of STATUSES) for (const aiStatus of AI_STATUSES) for (const kind of ALL_KINDS) for (const hitlLabel of [true, false]) {
        const item = { issue: 1, status, aiStatus, kind, hitlLabel, labels: [HOST_ONLY_LABEL] };
        assert.equal(phaseForItem(item, { monitorReleased: true, pr: 9 }), null, `${status}/${aiStatus}/${kind}`);
    }
    // 印を外せば、ふつうの Blocked に戻る
    assert.equal(phaseForItem({ issue: 1, status: 'Blocked', kind: 'Issue', hitlLabel: false, labels: [] }, {}), 'triage');
});

test('固着の回帰: In Progress で run が消えても stuck 検知 → Blocked → 解除で再開の経路がある', () => {
    // In Progress + AI 作業中（run 無し想定）は stuck 候補
    const inProgress = { issue: 1, status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false, labels: [] };
    assert.equal(isStuckCandidate(inProgress), true);
    // stuck 検知後は Blocked + HITL に置かれ、そこから 🙋 を外せば必ず再開できる
    const blocked = { issue: 1, status: 'Blocked', aiStatus: 'Implementing', hitlLabel: true, labels: [] };
    assert.equal(phaseForItem({ ...blocked, hitlLabel: false }, {}), 'triage');
    assert.equal(phaseForItem(blocked, { hitlSignals: { issueLabel: false, prLabel: true }, pr: 55 }), 'address-review');
});

test('#972 回帰: In Progress + 実作業系 AI Status + 🙋 HITL 残渣は worker 不在なら再開の出口を持つ', () => {
    // #972 のデッドエンド: phaseForItem 単体では null（出口なし）— これ自体は happy-path を
    // 壊さないよう温存されている。
    const residue = { issue: 973, status: 'In Progress', aiStatus: 'Addressing Comments', hitlLabel: true, labels: [] };
    assert.equal(phaseForItem(residue, { pr: 973 }), null, 'phaseForItem は従来どおり null（残渣は phase では動かさない）');
    // 実作業系 AI Status は human-resting とみなさない（whitelist で誤魔化さない）
    assert.equal(isHumanDrivenResting(residue), false);
    // stuck 検知は HITL を除外するので拾えない（#972 が固着した理由）
    assert.equal(isStuckCandidate(residue), false);
    // worker 不在（live 空）なら selectStalledInFlightItems が対応フェーズを与える = daemon 出口あり
    assert.deepEqual(
        selectStalledInFlightItems([residue], new Set()),
        [{ issue: 973, phase: 'address-review' }],
    );
    assert.equal(hasDaemonExit(residue), true);
    // 各 in-flight AI Status × HITL が worker 不在で出口を持つことを網羅的に確認
    for (const [aiStatus, phase] of Object.entries(IN_FLIGHT_WORK_PHASE_BY_AI_STATUS)) {
        const item = { issue: 5, status: 'In Progress', aiStatus, hitlLabel: true, labels: [] };
        assert.deepEqual(selectStalledInFlightItems([item], new Set()), [{ issue: 5, phase }]);
    }
    // worker が生存している間は再開しない（走行中の run を横取りしない）
    assert.deepEqual(selectStalledInFlightItems([residue], new Set([973])), []);
});

test('#1310 回帰: 実作業系フェーズが hitl で終えた item は 🙋 が外れるまで再ディスパッチされない', () => {
    const phases = [...new Set(Object.values(IN_FLIGHT_WORK_PHASE_BY_AI_STATUS))];
    for (const [aiStatus, phase] of Object.entries(IN_FLIGHT_WORK_PHASE_BY_AI_STATUS)) {
        assert.ok(phases.includes(phase));
        const before = { issue: 1282, status: 'In Progress', aiStatus, hitlLabel: false, labels: [] };
        const result = { issue: 1282, phase, signal: 'hitl', summary: 's', reason: 'infra が必要' };
        const after = applyIntentsToItem(
            { ...before, hitlLabel: hitlDesireFromResult(result) }, applyResult(result),
        );
        // 人間の判断待ちは Blocked（人間ゲート）へ回り、stalled 復帰・stuck 検知の対象から外れる
        assert.equal(after.status, 'Blocked', `${phase}: hitl は Blocked へ回す`);
        assert.equal(after.hitlLabel, true);
        assert.deepEqual(selectStalledInFlightItems([after], new Set()), [], `${phase}: 再ディスパッチしない`);
        assert.equal(isStuckCandidate(after), false);
        assert.equal(phaseForItem(after, {}), null, `${phase}: 🙋 がある間は動かない`);
        // 🙋 を外せば再開できる（PR なし → triage / PR あり → address-review）
        assert.equal(phaseForItem({ ...after, hitlLabel: false }, {}), 'triage');
        assert.equal(phaseForItem(after, { hitlSignals: { issueLabel: true, prLabel: false }, pr: 9 }), 'address-review');
    }
});

test('#3596: 実作業系フェーズの hitl → Blocked → モニターの答えで解除 → 元のフェーズへ戻る', () => {
    for (const [aiStatus, phase] of Object.entries(IN_FLIGHT_WORK_PHASE_BY_AI_STATUS)) {
        const before = { issue: 3572, status: 'In Progress', aiStatus, hitlLabel: false, labels: [] };
        const result = { issue: 3572, phase, signal: 'hitl', summary: 's', reason: 'モックアップの同意待ち' };
        const after = applyIntentsToItem(
            { ...before, hitlLabel: hitlDesireFromResult(result) }, applyResult(result),
        );
        assert.equal(after.status, 'Blocked');
        assert.equal(after.aiStatus, aiStatus, 'AI Status は実作業のまま残る');
        // モニターの「答えて先へ進める」で daemon が 🙋 を外した（ラベルの読み直し前でも）
        assert.equal(phaseForItem(after, { monitorReleased: true }), phase, `${aiStatus}: 元の ${phase} へ戻る`);
        assert.equal(phaseForItem({ ...after, hitlLabel: false }, { monitorReleased: true, pr: 9 }), phase);
    }
});

test('#3596: run の失敗の Blocked は、ラベルの解除で従来どおり triage / address-review', () => {
    const blocked = { issue: 1, status: 'Blocked', aiStatus: 'Implementing', hitlLabel: true, labels: [] };
    assert.equal(phaseForItem({ ...blocked, hitlLabel: false }, {}), 'triage');
    assert.equal(phaseForItem({ ...blocked, hitlLabel: false }, { pr: 5 }), 'address-review');
    // AI Status の無い Blocked（EPIC の Must の上限など）はモニターの解除でも従来どおり
    const noAi = { issue: 1, status: 'Blocked', aiStatus: null, hitlLabel: true, labels: [] };
    assert.equal(phaseForItem(noAi, { monitorReleased: true }), 'triage');
    assert.equal(phaseForItem(noAi, { monitorReleased: true, pr: 5 }), 'address-review');
});

test('#3596: 実作業の Blocked から戻った triage は、Sprint Backlog を Backlog へ下げない', () => {
    const intents = [{ field: 'Status', value: 'Backlog' }, { field: 'AI Status', value: null }, { field: 'Size', value: 'middle' }];
    for (const aiStatus of ['Implementing', 'Creating PR', 'Self-Reviewing', 'Addressing Comments', 'Running DoD']) {
        const out = keepSprintBacklogIntents(intents, { phase: 'triage', priorStatus: 'Blocked', priorAiStatus: aiStatus });
        assert.deepEqual(out, [{ field: 'Status', value: 'Sprint Backlog' }, { field: 'AI Status', value: null }, { field: 'Size', value: 'middle' }], aiStatus);
    }
    // 対象外: triage 以外・Blocked 以外・実作業でない AI Status（understand は Sprint Backlog の前）・Backlog 以外
    assert.deepEqual(keepSprintBacklogIntents(intents, { phase: 'triage', priorStatus: 'New Item', priorAiStatus: null }), intents);
    assert.deepEqual(keepSprintBacklogIntents(intents, { phase: 'triage', priorStatus: 'Blocked', priorAiStatus: 'Understanding' }), intents);
    assert.deepEqual(keepSprintBacklogIntents(intents, { phase: 'triage', priorStatus: 'Blocked', priorAiStatus: null }), intents);
    assert.deepEqual(keepSprintBacklogIntents(intents, { phase: 'discuss', priorStatus: 'Blocked', priorAiStatus: 'Implementing' }), intents);
    const icebox = [{ field: 'Status', value: 'Sprint Backlog' }];
    assert.deepEqual(keepSprintBacklogIntents(icebox, { phase: 'triage', priorStatus: 'Blocked', priorAiStatus: 'Implementing' }), icebox);
    // daemon の結果の反映（resolveRunOutcome）でも同じ（EPIC の流れでなくても）
    const result = { issue: 3572, phase: 'triage', signal: 'done', summary: 's', nextStatus: 'Backlog', size: 'middle', kind: 'Issue' };
    const outcome = resolveRunOutcome(result, { epicFlow: false, priorStatus: 'Blocked', priorAiStatus: 'Implementing' });
    const status = outcome.intents.find((i) => i.field === 'Status');
    assert.equal(status.value, 'Sprint Backlog');
    // 下げなかった結果は、次の tick で implement へ進む
    const after = applyIntentsToItem({ issue: 3572, status: 'Blocked', aiStatus: 'Implementing', hitlLabel: false, kind: 'Issue', labels: [] }, outcome.intents);
    assert.equal(phaseForItem(after, {}), 'implement');
});

test('#1310: 明示の nextStatus / nextAiStatus を持つ hitl は従来どおり（Blocked で上書きしない）', () => {
    const review = applyResult({ issue: 1, phase: 'address-review', signal: 'hitl', summary: 's', reason: 'r', nextStatus: 'Review' });
    assert.deepEqual(review, [{ field: 'Status', value: 'Review' }]);
    const checkpoint = applyResult({
        issue: 1, phase: 'implement', signal: 'hitl', summary: 's', reason: 'r', nextAiStatus: 'Awaiting Continuation',
    });
    assert.deepEqual(checkpoint, [{ field: 'AI Status', value: 'Awaiting Continuation' }]);
    // 判断待ちの AI Status を自前で持つフェーズ（triage / decompose）は Status を動かさない
    for (const phase of ['triage', 'decompose', 'discuss']) {
        assert.deepEqual(applyResult({ issue: 1, phase, signal: 'hitl', summary: 's', reason: 'r' }), []);
    }
});

test('#1310 / #972: Status 書き込みが失敗して 🙋 だけ付いた In Progress は従来どおり自動再開する', () => {
    // Blocked 書き込みが落ちると In Progress / 実作業系 AI Status / 🙋 のまま残る（#972 と同じ形）
    const residue = { issue: 1282, status: 'In Progress', aiStatus: 'Implementing', hitlLabel: true, labels: [] };
    assert.deepEqual(selectStalledInFlightItems([residue], new Set()), [{ issue: 1282, phase: 'implement' }]);
});

test('#1130 回帰: 未分解 EPIC は 🧭 tracking で締め出されず、HITL 解除で decompose へ戻る', () => {
    // #1129 の状況: decompose が分解案 HITL で停止（In Progress / Decomposing / 🙋）
    const undecomposed = {
        issue: 1129, status: 'In Progress', aiStatus: 'Decomposing', kind: 'EPIC',
        hitlLabel: true, labels: [], subIssues: { total: 0, completed: 0 },
    };
    // 人間が 🙋 を外す（= 分解案の承認）と decompose が再ディスパッチされる
    assert.equal(phaseForItem({ ...undecomposed, hitlLabel: false }, {}), 'decompose');
    // コメントだけ（ラベルを触らない）では再開しない
    assert.equal(phaseForItem(undecomposed, { humanSpokeLast: true }), null);
    // 🧭 tracking が付いていると出口が消える（= 未分解 EPIC には決して付けてはいけない）
    assert.equal(
        phaseForItem({ ...undecomposed, hitlLabel: false, labels: [TRACKING_LABEL] }, {}),
        null,
    );
    // ラベル判定は labelActions/healingLabelActions のどちらの経路でも 🧭 を付けない
    const { labelActions, healingLabelActions, AUTOPILOT_LABEL } = require('../src/phases');
    assert.ok(!labelActions(undecomposed, [AUTOPILOT_LABEL]).add.includes(TRACKING_LABEL));
    assert.ok(!healingLabelActions(undecomposed, [AUTOPILOT_LABEL]).add.includes(TRACKING_LABEL));
});

/** 分解の前の EPIC（🧭 なし）で、子があっても 🧭 を付けない組（#5553・表の #6c） */
const BEFORE = ['Triaging', 'Understanding', 'Discussing'];
const MIDWAY = [...BEFORE, 'Decomposing', 'Awaiting Continuation'];
const UNSPLIT = {
    'New Item': [null, ...MIDWAY], Backlog: [null, ...MIDWAY], 'Sprint Backlog': [null, ...MIDWAY], Icebox: [null, ...MIDWAY],
    'In Progress': MIDWAY,
    // 分解の途中で失敗したものも、🙋 を外すと分解をやり直す（#6308）
    Blocked: [null, ...MIDWAY],
};

test('#5553: 子が先に付いた EPIC でも、分解の前なら 🧭 を付けず、分解済みには付ける', () => {
    const { healingLabelActions, AUTOPILOT_LABEL } = require('../src/phases');
    for (const status of STATUSES.filter((s) => !TERMINAL_STATUSES.has(s))) {
        for (const aiStatus of AI_STATUSES) {
            for (const hitlLabel of [false, true]) {
                const item = { issue: 1, status, aiStatus, kind: 'EPIC', hitlLabel, labels: [], subIssues: { total: 1, completed: 0 } };
                const { add, remove } = healingLabelActions(item, [AUTOPILOT_LABEL]);
                const name = `${status} / ${aiStatus} / 🙋=${hitlLabel}`;
                assert.equal(add.includes(TRACKING_LABEL), !(UNSPLIT[status] || []).includes(aiStatus), name);
                // 手で付けた 🧭 はどの状態でも外さない
                assert.ok(!healingLabelActions(item, [AUTOPILOT_LABEL, TRACKING_LABEL]).remove.includes(TRACKING_LABEL), name);
                assert.ok(!remove.includes(TRACKING_LABEL), name);
            }
        }
    }
});

test('#5553: 子が 1 つ付いた EPIC は、着手 → 分解案の承認 → 区切りのどこでも decompose に進み、分解済みになると二度目は始まらない', () => {
    const { healingLabelActions } = require('../src/phases');
    // 1 回の見まわり（ラベルの担保 → フェーズの選択）
    const tick = (o, ctx = {}) => {
        const item = { issue: 1, kind: 'EPIC', hitlLabel: false, labels: [], subIssues: { total: 1, completed: 1 }, ...o };
        const labels = [...item.labels, ...healingLabelActions(item, item.labels).add];
        return { labels, phase: phaseForItem({ ...item, labels }, ctx) };
    };
    assert.equal(tick({ status: 'Sprint Backlog', aiStatus: null }).phase, 'decompose');
    assert.equal(tick({ status: 'In Progress', aiStatus: 'Decomposing' }).phase, 'decompose');
    assert.equal(tick({ status: 'In Progress', aiStatus: 'Awaiting Continuation' }, { continuation: { phase: 'decompose' } }).phase, 'decompose');
    // 分解案を見て Backlog・Icebox に戻した EPIC も、Sprint Backlog に動かせば始まる
    for (const aiStatus of ['Decomposing', 'Awaiting Continuation']) {
        const shelved = tick({ status: 'Backlog', aiStatus });
        assert.ok(!shelved.labels.includes(TRACKING_LABEL), aiStatus);
        assert.equal(tick({ status: 'Sprint Backlog', aiStatus, labels: shelved.labels }).phase, 'decompose', aiStatus);
    }
    // 分解を始める前に止まったものは、🙋 を外すと、子の無い EPIC と同じく triage から再開する
    for (const aiStatus of [null, 'Triaging']) assert.equal(tick({ status: 'Blocked', aiStatus }).phase, 'triage', String(aiStatus));
    // 分解の途中で止まったものは、子の有無・済み・PR によらず分解をやり直す。分解済みのものは始まらない（#6308）
    for (const aiStatus of ['Decomposing', 'Awaiting Continuation']) {
        for (const subIssues of [{ total: 0, completed: 0 }, { total: 3, completed: 1 }, { total: 3, completed: 3 }]) {
            for (const ctx of [{}, { pr: 9 }, { monitorReleased: true }]) {
                assert.equal(tick({ status: 'Blocked', aiStatus, subIssues }, ctx).phase, 'decompose', `${aiStatus} ${JSON.stringify([subIssues, ctx])}`);
            }
            assert.equal(tick({ status: 'Blocked', aiStatus, subIssues, hitlLabel: true }).phase, null, '🙋 があるあいだは待つ');
            assert.equal(tick({ status: 'Blocked', aiStatus, subIssues, labels: [TRACKING_LABEL] }).phase, null, '🧭 があれば分解済み');
        }
    }
    assert.equal(phaseForItem({ issue: 1, status: 'Blocked', aiStatus: 'Decomposing', kind: 'Issue', hitlLabel: false, labels: [] }, {}), 'triage');
    for (const status of ['In Progress', 'Backlog', 'Sprint Backlog']) {
        const done = tick({ status, aiStatus: 'EPIC Decomposed' });
        assert.ok(done.labels.includes(TRACKING_LABEL), status);
        assert.equal(done.phase, null, status);
    }
    assert.ok(tick({ status: 'In Progress', aiStatus: 'Release Check' }).labels.includes(TRACKING_LABEL));
});

test('#1315: 🔬 spike は実装前の相談・質問待ちだけに付き、implement 以降・終端では必ず外れる', () => {
    const { isSpikeItem, labelActions, SPIKE_LABEL } = require('../src/phases');
    // 実装（implement）以降の AI Status。ここに来たら Spike ではない
    const POST_IMPLEMENT = new Set(['Implementing', 'Creating PR', 'Self-Reviewing', 'Addressing Comments',
        'Running DoD', 'Awaiting Continuation', 'EPIC Decomposed']);
    for (const status of STATUSES) {
        for (const aiStatus of AI_STATUSES) {
            for (const hitlLabel of [true, false]) {
                const item = { status, aiStatus, hitlLabel };
                const spike = isSpikeItem(item);
                const where = `${status}/${aiStatus}/${hitlLabel}`;
                if (TERMINAL_STATUSES.has(status) || status === 'Icebox' || POST_IMPLEMENT.has(aiStatus)) {
                    assert.equal(spike, false, where);
                }
                // ラベルは状態の導出（付いていれば外す / 無ければ付ける、のどちらか一方だけ）
                const withLabel = labelActions(item, [SPIKE_LABEL]);
                const without = labelActions(item, []);
                assert.equal(withLabel.remove.includes(SPIKE_LABEL), !spike, where);
                assert.equal(without.add.includes(SPIKE_LABEL), spike, where);
            }
        }
    }
});

test('#1315: 🙋 の非終端 item は必ず「何待ちか」の理由を 1 つ持つ', () => {
    const { humanWaitReason, HUMAN_WAIT_REASONS } = require('../src/phases');
    const keys = new Set(HUMAN_WAIT_REASONS.map((r) => r.key));
    for (const status of STATUSES) {
        if (TERMINAL_STATUSES.has(status) || status === 'Icebox') continue;
        for (const aiStatus of AI_STATUSES) {
            const reason = humanWaitReason({ status, aiStatus, hitlLabel: true });
            assert.ok(keys.has(reason), `${status}/${aiStatus}: ${reason}`);
        }
    }
});

// EPIC の流れ（#2385）: topic 宛ての PR の状態にも出口がある
test('#23/#24: EPIC の流れの自動マージ待ちと Must の直しに出口がある', () => {
    const { selectAutoMergeCandidates, markAutoMergeContexts } = require('../src/epic-flow');
    // #23: Review + 🙋 なし + PR の base が topic → フェーズは動かず、D: 自動マージが出口
    const waiting = { issue: 1, status: 'Review', aiStatus: null, hitlLabel: false, kind: 'Issue', labels: [] };
    const contexts = markAutoMergeContexts({ 1: { pr: 9, prBase: 'topic/epic-1' } });
    assert.equal(phaseForItem(waiting, contexts[1]), null);
    assert.equal(selectAutoMergeCandidates([waiting], new Set(), contexts).length, 1);
    // 🙋 を付けると従来の人間ゲート（外すと address-review だが autoMerge なのでマージ待ちに戻る）
    assert.equal(phaseForItem({ ...waiting, hitlLabel: true }, contexts[1]), null);
    assert.equal(selectAutoMergeCandidates([{ ...waiting, hitlLabel: true }], new Set(), contexts).length, 0);
    // #2721: 🙋 の解除は Issue と PR の OR（I2）。PR の 🙋 だけを外しても D: 自動マージが出口になる
    for (const hitlSignals of [{ issueLabel: true, prLabel: false }, { issueLabel: false, prLabel: true }]) {
        const released = markAutoMergeContexts({ 1: { pr: 9, prBase: 'topic/epic-1', hitlSignals } });
        const item = { ...waiting, hitlLabel: hitlSignals.issueLabel };
        assert.equal(phaseForItem(item, released[1]), null);
        assert.equal(selectAutoMergeCandidates([item], new Set(), released).length, 1);
    }
    // #24: In Progress + Addressing Comments + 🙋 なし → A: address-review
    for (const hitl of [false, true]) {
        const fixing = { issue: 2, status: 'In Progress', aiStatus: 'Addressing Comments', hitlLabel: hitl, kind: 'Issue', labels: [] };
        if (!hitl) assert.equal(phaseForItem(fixing, {}), 'address-review');
        // worker 不在なら stalled 復帰も同じフェーズへ
        assert.equal(selectStalledInFlightItems([fixing], new Set()).length, 1);
    }
});

// #5（Backlog・Discussing 以外）の EPIC は、🙋 の有無によらずモニターの「分解を始めてもらう」（H）で
// Sprint Backlog へ動かせる。質問に答えると 🙋 は外れて Backlog に残るので、🙋 を条件にすると
// 作業机のボタンが断られて H の出口が塞がる（#2862）。動かした先（#6）では decompose が拾う
test('#5 Backlog EPIC: the monitor decompose exit works with and without 🙋', () => {
    const { planDelegate, HITL_LABEL } = require('../src/phases');
    for (const hitlLabel of [true, false]) {
        const item = { issue: 1, status: 'Backlog', aiStatus: null, kind: 'EPIC', hitlLabel, labels: hitlLabel ? [HITL_LABEL] : [] };
        const p = planDelegate(item);
        assert.equal(p.ok, true, `hitl=${hitlLabel}`);
        assert.equal(p.action, 'decompose');
        const moved = applyIntentsToItem({ ...item, hitlLabel: false, labels: [] }, p.intents);
        assert.equal(phaseForItem(moved), 'decompose', `hitl=${hitlLabel}`);
    }
});

// #5（Backlog・Discussing 以外）の Issue（Kind=EPIC 以外）は、モニターの「AI に始めてもらう」（H）で Sprint Backlog へ
// 動かせる（#3167）。🙋 なし（triage が「いまは進めない」と置いたもの）はそのまま、🙋 付き（人間の作業）は人間の確かめが
// あるときだけ。動かした先（#7）では、ふつうの実装の流れ（implement）が拾う
test('#5 Backlog Issue: the monitor start exit moves it to Sprint Backlog (human work needs confirmation)', () => {
    const { planDelegate, HITL_LABEL } = require('../src/phases');
    for (const hitlLabel of [false, true]) {
        const item = { issue: 1, status: 'Backlog', aiStatus: null, kind: 'Issue', hitlLabel, labels: hitlLabel ? [HITL_LABEL] : [] };
        if (hitlLabel) assert.equal(planDelegate(item).code, 'human-work');
        const p = planDelegate(item, { confirmHumanWork: hitlLabel });
        assert.equal(p.ok, true, `hitl=${hitlLabel}`);
        assert.equal(p.action, 'start');
        const moved = applyIntentsToItem({ ...item, hitlLabel: false, labels: [] }, p.intents);
        assert.equal(moved.status, 'Sprint Backlog');
        assert.equal(phaseForItem(moved), 'implement', `hitl=${hitlLabel}`);
    }
});

test('#20 確かめ直し: 戻し先は出口のある状態。開いた PR があれば implement ではなく address-review から続ける（#4313）', () => {
    const R = require('../src/recheck');
    const sched = { at: '2026-12-23', from: '2026-12-23', attempt: 0 };
    const now = Date.parse('2026-12-23T00:00:00Z');
    const base = { issue: 1, status: 'Icebox', aiStatus: null, kind: 'Issue', hitlLabel: false, labels: [] };
    // 進められる・PR なし → Sprint Backlog → implement
    const noPr = R.recheckOutcomePlan(sched, { outcome: 'ready', findings: '' }, now, { status: 'Icebox', pr: null });
    assert.equal(phaseForItem(applyIntentsToItem(base, noPr.intents)), 'implement');
    // 進められる・PR あり → Blocked（🙋 なし）→ address-review（PR を作り直さない）
    const withPr = R.recheckOutcomePlan(sched, { outcome: 'ready', findings: '' }, now, { status: 'Icebox', pr: 9 });
    const moved = applyIntentsToItem(base, withPr.intents);
    assert.equal(moved.status, 'Blocked');
    assert.equal(phaseForItem(moved, { pr: 9, hitlSignals: { issueLabel: false, prLabel: false } }), 'address-review');
    // 確かめられない・PR あり → Blocked + 🙋 は人間の番。🙋 を外すと address-review
    const hitl = R.recheckOutcomePlan(sched, { outcome: 'unknown', findings: '' }, now, { status: 'Icebox', pr: 9 });
    const waiting = { ...applyIntentsToItem(base, hitl.intents), hitlLabel: true };
    assert.equal(hitl.addHitl, true);
    assert.equal(hitl.addPrHitl, 9); // PR にも付ける（片面だけだと OR の解除で人間を待たずに動き出す）
    assert.equal(phaseForItem(waiting, { pr: 9, hitlSignals: { issueLabel: true, prLabel: true } }), null);
    assert.equal(phaseForItem({ ...waiting, hitlLabel: false }, { pr: 9, hitlSignals: { issueLabel: false, prLabel: false } }), 'address-review');
});

/** Status × AI Status × 🙋 × 🧭 の全組み合わせの item（#4642） */
function allItemsOf(kind) {
    const out = [];
    for (const status of STATUSES) {
        for (const aiStatus of AI_STATUSES) {
            for (const hitlLabel of [false, true]) {
                for (const labels of [[], [TRACKING_LABEL]]) {
                    out.push({ issue: 1, itemId: 'I1', status, aiStatus, kind, hitlLabel, labels, assignees: [] });
                }
            }
        }
    }
    return out;
}

/** phaseForItem に渡しうる付帯情報（ゲートの解除・モニターの解除・PR・区切りの続き・自動マージ） */
const ALL_CTXS = [
    {},
    { pr: 100 },
    { monitorReleased: true },
    { monitorReleased: true, pr: 100 },
    { hitlSignals: { issueLabel: true, prLabel: false }, pr: 100 },
    { hitlSignals: { issueLabel: false, prLabel: false }, pr: 100, autoMerge: true },
    { continuation: { phase: 'implement' } },
];

test('#25: Kind=Task はどの Status・AI Status・🙋・🧭・解除の合図でもフェーズに回らない（#4642）', () => {
    for (const item of allItemsOf('Task')) {
        for (const ctx of ALL_CTXS) {
            const label = JSON.stringify({ ...item, ctx });
            assert.equal(phaseForItem(item, ctx), null, label);
            assert.equal(isActionable(item, { ctx }), false, label);
            assert.deepEqual(selectActionable([item], { limit: Infinity, contexts: { 1: ctx } }), [], label);
        }
    }
});

test('#25: Kind=Task は、フェーズを通らない経路（stalled 復帰・stuck・ゲート・自動マージ・リリース確認など）でも選ばれない（#4642）', () => {
    for (const item of allItemsOf('Task')) {
        const label = JSON.stringify(item);
        const board = { ...item, hitl: item.hitlLabel, tracker: isTrackerItem(item), subIssues: { total: 1, completed: 1 } };
        const ctx = { 1: { pr: 100, autoMerge: true, monitorReleased: true } };
        assert.deepEqual(selectStalledInFlightItems([item], new Set()), [], label);
        assert.equal(isStuckCandidate(item), false, label);
        assert.equal(isGateItem(item), false, label);
        assert.equal(isTrackerItem(item), false, label);
        assert.deepEqual(selectMergeCandidates([item]), [], label);
        assert.deepEqual(mergeProgressionIntents(item, true), [], label);
        assert.deepEqual(selectPrSyncCandidates([item]), [], label);
        assert.deepEqual(selectHitlActivityTargets([board]), [], label);
        assert.equal(needsDodHandoff(item, { hasPr: true }), false, label);
        assert.deepEqual(selectAutoMergeCandidates([item], new Set(), ctx), [], label);
        assert.deepEqual(selectHumanReleases([item], ctx), [], label);
        assert.deepEqual(selectTopicConflictWatch([board], { now: 0 }), [], label);
        assert.deepEqual(selectReleaseCheckEntries([board]), [], label);
        const p = planDelegate(item, { confirmHumanWork: true });
        assert.equal(p.ok, false, label);
        assert.equal(p.code, 'task', label);
    }
});

test('#25: Kind=Task の出口は人間。閉じれば closed 整合で Close、Kind を Issue に直せばふつうの Issue に戻る（#4642）', () => {
    for (const item of allItemsOf('Task')) {
        if (TERMINAL_STATUSES.has(item.status)) continue;
        assert.equal(selectClosedToReconcile([item], new Set([1])).length, 1, JSON.stringify(item));
    }
    const task = { issue: 1, status: 'Sprint Backlog', aiStatus: null, kind: 'Task', hitlLabel: false, labels: [] };
    assert.equal(phaseForItem({ ...task, kind: 'Issue' }), 'implement');
    // 🙋 付きは「人間の作業」。ゴーサイン・レビュー待ちなど、🙋 を外せば AI が進む理由にしない
    for (const item of allItemsOf('Task')) {
        if (TERMINAL_STATUSES.has(item.status) || item.status === 'Icebox') continue;
        assert.equal(humanWaitReason(item), item.hitlLabel ? 'hand' : null, JSON.stringify(item));
    }
});

test('Kind が空の item は Kind=Issue と同じに動く（Task を外しても変わらない・#4642）', () => {
    const empty = allItemsOf(null);
    allItemsOf('Issue').forEach((issue, i) => {
        for (const ctx of ALL_CTXS) assert.equal(phaseForItem(empty[i], ctx), phaseForItem(issue, ctx), JSON.stringify({ ...issue, ctx }));
        assert.equal(isStuckCandidate(empty[i]), isStuckCandidate(issue));
        assert.equal(isGateItem(empty[i]), isGateItem(issue));
        assert.equal(selectMergeCandidates([empty[i]]).length, selectMergeCandidates([issue]).length);
        assert.equal(selectStalledInFlightItems([empty[i]], new Set()).length, selectStalledInFlightItems([issue], new Set()).length);
    });
});

test('#25: Kind=Task も、⏳ / 🚀 after-release のあいだは依存待ち（人間の作業に数えない・#4642）', () => {
    for (const label of ['⏳ waiting', '🚀 after-release']) {
        const item = { issue: 1, status: 'Backlog', aiStatus: null, kind: 'Task', hitlLabel: true, labels: [label] };
        assert.equal(humanWaitReason(item), 'waiting', label);
    }
});

test('#25: タスクの実行の対象は、担当の Kind=Task の非終端だけ（Icebox は止めたもの・#4644）', () => {
    for (const kind of ['Task', 'Issue', 'EPIC', null]) {
        for (const item of allItemsOf(kind)) {
            const want = kind === 'Task' && !TERMINAL_STATUSES.has(item.status) && item.status !== 'Icebox';
            assert.equal(selectTaskIssueItems([item]).length, want ? 1 : 0, JSON.stringify(item));
        }
    }
    const task = { issue: 1, status: 'Backlog', kind: 'Task', assignees: ['bob'] };
    assert.deepEqual(selectTaskIssueItems([task], { assignee: 'alice' }), []);
});

test('#25: 目印のどの状態でも、🙋 が付いているあいだは実行しない。外せば必ず出口がある（#4644）', () => {
    const sha = 'a'.repeat(64);
    for (const task of [{ type: 'once', at: 1000, cron: null, builtin: null }, { type: 'cron', at: null, cron: '0 9 * * *', builtin: null }]) {
        for (const state of [null, ...TASK_STATES]) {
            for (const recSha of [sha, 'b'.repeat(64)]) {
                const nowMs = Date.UTC(2026, 11, 28);
                const record = state && { run: 1, at: 1000, next: task.type === 'once' && !['waiting', 'running'].includes(state) ? null : 1000, state, sha: recSha };
                const label = JSON.stringify({ task, record });
                const step = (hitl) => taskStepPlan(task, record, { sha, sinceMs: 0, nowMs, hitl }).action;
                assert.notEqual(step(true), 'go', label);
                // 済んだ一度きりだけが、予定の無い idle（閉じるか、日時を書きかえる）
                const finished = task.type === 'once' && ['done', 'failed'].includes(state);
                assert.ok(finished ? step(false) === 'idle' : ['ask', 'go', 'interrupted'].includes(step(false)), `${label} → ${step(false)}`);
            }
        }
    }
});

test('分解の途中で triage が先に走った EPIC の子は、Backlog で止めずに Sprint Backlog へ進める', () => {
    const intents = [{ field: 'Status', value: 'Backlog' }, { field: 'AI Status', value: null }, { field: 'Kind', value: 'Issue' }];
    const result = { phase: 'triage', signal: 'done', nextStatus: 'Backlog', nextAiStatus: null, kind: 'Issue' };
    const started = { status: 'In Progress', kind: 'EPIC' };
    const statusOf = (list) => list.find((i) => i.field === 'Status').value;
    assert.equal(statusOf(startEpicChildIntents(intents, result, { priorStatus: null, parent: started })), 'Sprint Backlog');
    assert.equal(statusOf(startEpicChildIntents(intents, result, { priorStatus: 'New Item', parent: started })), 'Sprint Backlog');
    // Status のほかは変えない
    assert.deepEqual(startEpicChildIntents(intents, result, { priorStatus: null, parent: started }).slice(1), intents.slice(1));
    // 始めていない・止めた EPIC の子、EPIC でない親、親が無い・読めないものは、いままでどおり Backlog
    for (const parent of [null, undefined, { status: 'Backlog', kind: 'EPIC' }, { status: 'In Progress', kind: 'Issue' }]) {
        assert.equal(statusOf(startEpicChildIntents(intents, result, { priorStatus: null, parent })), 'Backlog');
    }
    // 対象外: New Item から始まっていない・triage 以外・相談中・EPIC と判定・Backlog 以外の提案
    assert.equal(mayStartEpicChild(result, 'Blocked'), false);
    assert.equal(mayStartEpicChild({ ...result, phase: 'discuss' }, null), false);
    assert.equal(mayStartEpicChild({ ...result, signal: 'hitl', nextAiStatus: 'Discussing' }, null), false);
    assert.equal(mayStartEpicChild({ ...result, kind: 'EPIC' }, null), false);
    assert.equal(mayStartEpicChild({ ...result, nextStatus: 'Icebox' }, null), false);
});

test('#16b・#16c: ［まだ出さない］と、マージ待ちの版の変更のどの並びにも出口がある（#6080）', () => {
    const rc = require('../src/release-check');
    const ap = require('../src/release-approve');
    const bot = require('../src/phases').getAutopilotBot();
    const [V1, V2] = ['a'.repeat(40), 'b'.repeat(40)];
    const say = (body) => ({ body, user: { login: bot.login, type: 'Bot', id: bot.id } });
    const ok = (head) => say(rc.releaseResultMarker(5, { allOk: true, pr: 9, head }));
    const start = [say(`${rc.releaseCheckMarker(5)}\n### R1. 題`), say(rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ok', note: '' }], comment: '' })), ok(V1)];
    const ask = (n, head) => say(ap.askComment({ round: 5, head, n, reason: 'x' }));
    const plan = (n, head) => say(ap.planComment({ round: 5, head, n, text: 'y' }));
    const reopen = say(ap.reopenComment({ round: 5, from: V1, to: V2, points: ['R1'] }));
    // 理由が残っているあいだだけ plan。案が付いた・戻した・版が変わって始めからにしたら、plan を抜ける（同じ段をくり返さない）
    for (const [name, more, mode] of [
        ['理由', [ask(1, V1)], 'plan'], ['案', [ask(1, V1), plan(1, V1)], 'collect'], ['考え中に戻した', [ask(1, V1), reopen], 'collect'],
        ['考え中に版が変わった', [ask(1, V1), ok(V2)], 'collect'], ['そのあとの理由', [ask(1, V1), ok(V2), ask(2, V2)], 'plan'],
        ['戻したあと、次の回の観点ができた', [reopen, say(`${rc.releaseCheckMarker(6)}\n### R1. 題`)], 'collect'],
    ]) assert.equal(rc.releaseCheckMode([...start, ...more]).mode, mode, name);
});
