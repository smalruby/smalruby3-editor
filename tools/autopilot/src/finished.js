'use strict';
/**
 * finished.js — マージしたものが本番に出たか・いつまで覚えておくかの判断の純粋関数（#6031・EPIC #5985 の M6・M14）。
 *
 * 人間が GitHub でマージすると、EPIC も小さなタスクも終端の Status になり、板からもすぐ消える（Project からは 1 日でアーカイブ
 * される）。そのあとの「本番へ出るのを待っています」「済み」は、ここの記録（1 件 = entry）で出す。
 *
 * 本番に出たかは、デプロイの workflow の run の**段**で決める。run が成功しただけでは決めない: 授業の時間（Release Gate）には、
 * run は成功しても本番へ上げない。上げた run の commit に、マージした commit が入っているかも見る（finished-io.js）。
 * 見分け方の表は `docs/autopilot/screens/epic-flow.md` の「マージから本番まで」。
 *
 * I/O・時計を持ち込まない。画面での出し方（きょう・たたむ・消える）は monitor-finished.js。
 */
const { TERMINAL_STATUSES, isAssignee } = require('./phases');
const { finishedDays } = require('./monitor-finished');

const DAY_MS = 24 * 60 * 60 * 1000;
/** エディタ（smalruby.app）を出す workflow・ジョブ・段。名前が本物と合うかは test/finished.test.js が見る */
const SITE_WORKFLOW = 'ci-cd.yml';
const SITE_JOB = 'build-and-deploy';
const SITE_UPLOAD_STEP = 'Upload to the S3 site bucket';
/** infra を出す workflow。ジョブは `[<project>] deploy prod`（人間が承認して出すときは、うしろに（…）が付く） */
const INFRA_WORKFLOW = 'deploy-infra-stg.yml';
/** デプロイのジョブの前で止めるジョブ。落ちると、デプロイのジョブは「飛ばした」になり、本番へは出ない */
const RELEASE_GATE_JOB = 'release-gate';
const INFRA_SELECT_JOB = '対象プロジェクトの選定';
/** この日数より前に閉じた・マージしたものは載せない（daemon が止まっていた週末の分は拾う） */
const LOOK_BACK_DAYS = 7;
/** 済んでから、記録を残す日数（見ていないあいだと、見た日のうちは、過ぎても残す）。画面で出す日数より長くする（端の日を、画面の時計のずれで欠かさない） */
const KEEP_DAYS = finishedDays() + 2;
/** 本番に出ないまま、これだけたったら追うのをやめる（出なかった topic などを、いつまでも読み続けない） */
const WAIT_MAX_DAYS = 30;
/** GitHub の時刻の秒の丸めと、Project の書きこみが一覧に出るまでの遅れをみる幅 */
const SLACK_MS = 60_000;

/**
 * 変えたファイルから、出る先を決める。
 * @param {string[]} files 変えたファイル（名前を変えたものは前の名前も）
 * @param {object} o { isSite: (file) => boolean（ci-cd.yml の paths-ignore に当たらない）, isCdk: (project) => boolean, truncated: 全部は読めなかった }
 * @returns {{site:boolean, infra:string[]}}
 */
function deployTargets(files, { isSite, isCdk, truncated = false }) {
    const infra = new Set();
    for (const f of files) {
        const m = /^infra\/([^/]+)\//.exec(f);
        if (m && isCdk(m[1])) infra.add(m[1]);
    }
    return { site: truncated || files.some(isSite), infra: [...infra].sort() };
}

/**
 * 終わったばかりで、まだ見ていない Issue を選ぶ。
 * @param {object[]} items Project の一覧
 * @param {object} o { assignee, now, store }
 * @returns {object[]}
 */
function selectFinishedCandidates(items, { assignee, now, store }) {
    // 初めて動かすときは、もう人間が知っている何日分もを「済み」に並べない
    const from = now - (store.first ? 1 : LOOK_BACK_DAYS) * DAY_MS;
    return (items || []).filter((it) => it && TERMINAL_STATUSES.has(it.status) && it.kind !== 'Task' && isAssignee(it, assignee)
        && !store.items[it.issue] && store.checked[it.issue] !== checkedKey(it)
        && !(it.closedAt && Date.parse(it.closedAt) < from));
}

/** 見た印。閉じなおすと変わるので、もう 1 度見る */
const checkedKey = (it) => it.closedAt || 'open';

/**
 * マージした PR のうち、いちばん新しいもの。
 * @param {object[]} prs [{number, state}]
 * @param {number} [counted] 開き直す前に「済み」と数えた PR。これまでのものは、今回のマージではない
 * @returns {number|null}
 */
function mergedPrNumber(prs, counted = 0) {
    const nums = (prs || []).filter((p) => p && p.state === 'MERGED' && p.number > (counted || 0)).map((p) => p.number);
    return nums.length ? Math.max(...nums) : null;
}

/**
 * 1 つの run のジョブから、どこへ出たかを読む。
 * @param {object[]} jobs [{name, conclusion, completed_at, steps: [{name, conclusion}]}]
 * @returns {{site:(number|null), infra:Object<string, number>}} 出た時刻（ms）
 */
function runDeployFacts(jobs) {
    const out = { site: null, infra: {} };
    for (const j of jobs || []) {
        if (!j || j.conclusion !== 'success') continue;
        const ok = (start) => (j.steps || []).some((s) => String(s.name).startsWith(start) && s.conclusion === 'success');
        const at = Date.parse(j.completed_at);
        if (j.name === SITE_JOB && ok(SITE_UPLOAD_STEP)) out.site = at;
        const m = /^\[([^\]]+)\] deploy prod/.exec(j.name);
        // 差分が無ければ deploy は飛ばされるが、本番はもう同じ中身。授業の時間で止めたときは diff も飛ばされる
        if (m && (ok('cdk deploy (prod)') || ok('cdk diff (prod)'))) out.infra[m[1]] = at;
    }
    return out;
}

/**
 * 1 つの run のジョブから、どこへ出せなかったかを読む（P1）。取り消し（あとの push が追いこした）・飛ばし（授業の時間）は失敗ではない。
 * @param {object[]} jobs [{name, conclusion}]
 * @param {string} event run のきっかけ（push・schedule・workflow_dispatch）
 * @returns {{site:boolean, infra:string[], select:boolean}} select は、どの infra を出すかを選ぶ段で止まった（プロジェクトは分からない）
 */
function runDeployFailures(jobs, event) {
    const failed = (jobs || []).filter((j) => j && ['failure', 'timed_out'].includes(j.conclusion)).map((j) => String(j.name));
    const project = (name, stage) => (name.startsWith('[') && name.includes(`] deploy ${stage}`) ? name.slice(1, name.indexOf(']')) : null);
    const infra = new Set(failed.map((n) => project(n, 'prod')));
    // マージの run は stg → prod の順に出し、stg が 1 つでも落ちると、どのプロジェクトも prod へ出ない
    if (event === 'push' && failed.some((n) => project(n, 'stg'))) for (const j of jobs) infra.add(project(String(j.name), 'stg'));
    infra.delete(null);
    return { site: failed.includes(SITE_JOB) || failed.includes(RELEASE_GATE_JOB), infra: [...infra].sort(), select: failed.includes(INFRA_SELECT_JOB) };
}

/**
 * 中を読む run。マージのあとに始まって終わったものを、古い順に（初めて出た時刻を残すため）。PR の run は本番へ出ないので除く
 * （ブランチの名前だけで絞ると、外の人の fork の develop も混ざる）。
 * @param {object[]} runs [{id, attempt, sha, event, status, createdAt}]
 * @param {number} since いちばん古いマージの時刻
 * @returns {object[]}
 */
function runsToRead(runs, since) {
    return (runs || []).filter((r) => r.status === 'completed' && !/^pull_request/.test(r.event) && r.createdAt >= since - SLACK_MS)
        .sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * 出たことを entry に足す。全部の先に出たら doneAt が付く。
 * @param {object} entry
 * @param {{site:(number|null), infra:object}} facts runDeployFacts の結果
 * @returns {object} 新しい entry
 */
function applyDeploys(entry, facts) {
    const deployed = { ...entry.deployed };
    const t = entry.targets;
    if (t.site && facts.site && !deployed.site) deployed.site = facts.site;
    for (const p of t.infra) if (facts.infra[p] && !deployed[`infra/${p}`]) deployed[`infra/${p}`] = facts.infra[p];
    const need = [...(t.site ? ['site'] : []), ...t.infra.map((p) => `infra/${p}`)];
    const done = need.every((k) => deployed[k]);
    return { ...entry, deployed, doneAt: done ? Math.max(entry.mergedAt, ...need.map((k) => deployed[k])) : null };
}

/**
 * 出せなかったことを entry に足す。出た先には付けない（あとの失敗は、別の変更のもの・D40）。先ごとに、いちばん新しい run を残す。
 * @param {object} entry
 * @param {{site:boolean, infra:string[], select:boolean}} failed runDeployFailures の結果
 * @param {{sha:string, event:string, createdAt:number, url:string}} run
 * @returns {object} 新しい entry。当たるものが無ければ、同じ entry
 */
function applyFailures(entry, failed, run) {
    const select = failed.select && (run.event === 'schedule' || run.sha === entry.sha);
    const keys = [...(entry.targets.site && failed.site ? ['site'] : []),
        ...entry.targets.infra.filter((p) => select || failed.infra.includes(p)).map((p) => `infra/${p}`)]
        .filter((k) => !entry.deployed[k] && !(entry.failed && entry.failed[k] && entry.failed[k].at > run.createdAt));
    if (!keys.length) return entry;
    return { ...entry, failed: { ...entry.failed, ...Object.fromEntries(keys.map((k) => [k, { at: run.createdAt, url: run.url }])) } };
}

/** 画面に渡す失敗。まだ出ていない先だけを、エディタ・サーバーの順に、run ごとに 1 つ */
function publicFailures(entry) {
    const out = [];
    for (const [k, v] of Object.entries(entry.failed || {}).sort(([a], [b]) => (b === 'site') - (a === 'site') || (a < b ? -1 : 1))) {
        if (entry.deployed[k]) continue;
        const where = k === 'site' ? 'site' : 'infra';
        const projects = where === 'site' ? [] : [k.slice('infra/'.length)];
        const same = out.find((x) => x.where === where && x.url === v.url);
        if (same) same.projects.push(...projects);
        else out.push({ where, projects, url: v.url });
    }
    return out;
}

/**
 * 記録をいまの一覧に合わせる。開き直したもの・日のたったものを外す。まだ人間が見ていない済みは、何日たっても残す（D3）。
 * @param {object} store { items, checked, counted, first }
 * @param {object[]} items Project の一覧
 * @param {object} o { now, itemsAt: 一覧を読んだ時刻（閉じる前に読んだ一覧で、開き直したとみなさない） }
 * @returns {object} 新しい store
 */
function reconcileFinished(store, items, { now, itemsAt = now }) {
    const byIssue = new Map((items || []).filter(Boolean).map((it) => [it.issue, it]));
    const out = { ...store, items: {}, checked: {}, counted: { ...store.counted } };
    for (const [n, e] of Object.entries(store.items)) {
        const it = byIssue.get(Number(n));
        if (it && !TERMINAL_STATUSES.has(it.status) && itemsAt > (e.addedAt || 0) + 2 * SLACK_MS) { out.counted[n] = e.pr; continue; }
        // 長く見ていなかった済みは、見た日が終わるまで残す。日が終わるのは画面の時計なので、2 日の幅をみる
        const old = e.doneAt ? e.seenOn && now - e.doneAt > KEEP_DAYS * DAY_MS && now - Date.parse(`${e.seenOn}T12:00:00Z`) > 2 * DAY_MS
            : e.mergedAt && now - e.mergedAt > WAIT_MAX_DAYS * DAY_MS;
        if (old) {
            if (it) out.checked[n] = checkedKey(it);
            continue;
        }
        out.items[n] = e;
    }
    for (const [n, v] of Object.entries(store.checked)) if (byIssue.has(Number(n))) out.checked[n] = v;
    return out;
}

/**
 * 人間がモニターの画面で見た日を付ける。はじめて見た日だけを残す。
 * @param {object} store
 * @param {number[]} issues
 * @param {string} date 画面の日付（YYYY-MM-DD）。日が切りかわるのは人間の時計なので、daemon の時計では決めない
 * @param {number} now
 * @returns {{store:object, changed:number[]}|null} 日付がおかしければ null
 */
function markSeen(store, issues, date, now) {
    const t = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? Date.parse(`${date}T12:00:00Z`) : NaN;
    if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== date || Math.abs(t - now) > 2 * DAY_MS) return null;
    const next = { ...store.items };
    const changed = issues.filter((n) => next[n] && next[n].doneAt && !next[n].seenOn);
    for (const n of changed) next[n] = { ...next[n], seenOn: date };
    return { store: { ...store, items: next }, changed };
}

/**
 * `GET /board` に載せる形。
 * @param {object|null} store
 * @returns {object[]}
 */
function publicFinished(store) {
    return Object.values((store && store.items) || {}).map((e) => [e, publicFailures(e)]).map(([e, failed]) => ({
        issue: e.issue, title: e.title, url: e.url || null, size: e.size, priority: e.priority || null, pr: e.pr, mergedAt: e.mergedAt, doneAt: e.doneAt,
        toProd: !e.targets || e.targets.site || e.targets.infra.length > 0, seenOn: e.seenOn || null, ...(e.unseen ? { unseen: true } : {}), ...(failed.length ? { failed } : {}),
    }));
}

module.exports = {
    SITE_WORKFLOW, SITE_JOB, SITE_UPLOAD_STEP, INFRA_WORKFLOW, RELEASE_GATE_JOB, INFRA_SELECT_JOB, KEEP_DAYS, LOOK_BACK_DAYS, DAY_MS, SLACK_MS,
    deployTargets, selectFinishedCandidates, checkedKey, mergedPrNumber, runDeployFacts, runDeployFailures, runsToRead, applyDeploys, applyFailures, reconcileFinished, markSeen, publicFinished,
};
