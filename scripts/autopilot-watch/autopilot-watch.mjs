#!/usr/bin/env node
/**
 * autopilot の Bot が乗っ取られたときに気づくための、毎日の見張り。
 *
 * コンテナの外（GitHub Actions）で、develop のコードとして動く。Bot は develop を変えられないので、見る中身は変えられない。
 * 見つけたら Issue を作って人間に知らせるだけで、何も直さない。決まりと限りの正は docs/autopilot/compromise.md。
 *
 *   node scripts/autopilot-watch/autopilot-watch.mjs            # 見て、結果を出すだけ（手元でも動く）
 *   node scripts/autopilot-watch/autopilot-watch.mjs --notify   # 見つけたら Issue で知らせる（workflow が使う）
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * タスクを作り・書き・始めてよい人間。開発者が増えたら PR で足す。
 * 権限の API で調べずに名前を書くのは、API の失敗や権限の付けまちがいで通さないため。
 */
export const HUMANS = ['takaokouji'];

export const BOT_LOGIN = 'smalruby3-editor-bot';
export const HITL_LABEL = '🙋 HITL';
export const ALERT_TITLE = '[autopilot-watch] Bot のふだんと違う動きを見つけた';

/** 1 日の書きこみの上限。ふだんの忙しい日（Issue 73・PR 89・コメント 403）の 2 倍ほど */
export const DAILY_LIMITS = { issues: 150, prs: 200, comments: 900 };

/** 止められると守りが抜ける workflow */
export const GUARD_WORKFLOWS = ['autopilot-watch.yml', 'repo-checks.yml', 'release-gate.yml', 'security-monitor.yml'];

/** 変わったら知らせの材料に並べる、守りの設定の置き場 */
const GUARD_PATHS = [
    /^\.github\//,
    /^\.githooks\//,
    /^\.devcontainer\//,
    /^\.claude\//,
    /^CLAUDE\.md$/,
    /^bin\/(bot-|devc|devcontainer-|gh-admin|autopilot-push)/,
    /^scripts\/autopilot-watch\//,
];

const HOUR = 3600 * 1000;
const MAX_LOOKBACK = 14 * 24 * HOUR;

const isHuman = (actor) => Boolean(actor) && actor.__typename === 'User' && HUMANS.includes(actor.login);

/** 人が書いた文字を Issue に出さない。login だけを、決まった形のときに出す（メンションにもしない） */
const who = (actor) =>
    actor && /^[A-Za-z0-9-]+$/.test(actor.login || '') ? `\`${actor.login}\`（${actor.__typename === 'Bot' ? 'Bot' : 'User'}）` : '（分からない）';

/** 読み方は tools/autopilot/src/task-issues.js と同じか、それより広く取る（daemon が動かすものを見落とさない） */
export const isTaskBody = (body) => /^\s*(?:<!--\s*)?autopilot-task-[a-z0-9-]+[ \t]*[:：]/im.test(body || '');

export const isGuardPath = (path) => GUARD_PATHS.some((re) => re.test(path));

/**
 * どこまで遡って見るか。前に最後まで見た回の 2 時間前から（定期実行が抜けた日の分も見るため）。
 */
export const lookbackFrom = (lastSuccessAt, now) => {
    const last = lastSuccessAt ? Date.parse(lastSuccessAt) : NaN;
    if (Number.isNaN(last)) return now - 26 * HOUR;
    return Math.max(last - 2 * HOUR, now - MAX_LOOKBACK);
};

/** タスクの Issue 1 つ: 作った人・本文を最後に書いた人・見ている期間に 🙋 を外した人 */
export const checkTask = (issue, since) => {
    const found = [];
    if (!isHuman(issue.author)) found.push(`タスクの #${issue.number} を作ったのが人間ではない: ${who(issue.author)}`);
    if (issue.lastEditedAt && !isHuman(issue.editor)) {
        found.push(`タスクの #${issue.number} の本文を最後に書いたのが人間ではない: ${who(issue.editor)}`);
    }
    const releases = issue.timelineItems.nodes.filter((e) => e.label?.name === HITL_LABEL);
    const last = releases[releases.length - 1];
    for (const e of releases) {
        if ((e === last || Date.parse(e.createdAt) >= since) && !isHuman(e.actor)) {
            found.push(`タスクの #${issue.number} の 🙋 を人間でないものが外した: ${who(e.actor)}・${e.createdAt}`);
        }
    }
    return found;
};

/** develop に入った commit 1 つ: 人間が Approve したか、人間がマージした PR から来ているか */
export const checkCommit = (commit) => {
    const prs = commit.associatedPullRequests.nodes.filter((pr) => pr.merged && pr.baseRefName === 'develop');
    const ok = prs.some((pr) => isHuman(pr.mergedBy) || pr.reviews.nodes.some((r) => isHuman(r.author)));
    return ok ? [] : [`develop の ${commit.oid.slice(0, 10)} に、人間の承認が見つからない`];
};

/** develop のルールセット: 人間の承認を必須にする設定が残っているか */
export const checkRuleset = (ruleset) => {
    if (!ruleset) return ['develop のルールセットが無い'];
    const rule = (type) => (ruleset.rules || []).find((r) => r.type === type);
    const pr = rule('pull_request')?.parameters || {};
    const checks = [
        [ruleset.enforcement === 'active', '有効になっていない'],
        [(ruleset.conditions?.ref_name?.include || []).includes('~DEFAULT_BRANCH'), 'develop に掛かっていない'],
        [pr.required_approving_review_count >= 1, '承認が必須でない'],
        [pr.dismiss_stale_reviews_on_push === true, '承認のあとの push で承認が消えない'],
        [pr.require_last_push_approval === true, '最後に push した人のほかの承認が必須でない'],
        [Boolean(rule('non_fast_forward')), 'force push を止めていない'],
        [Boolean(rule('deletion')), 'ブランチの削除を止めていない'],
        [(rule('required_status_checks')?.parameters?.required_status_checks || []).length > 0, '必須のチェックが無い'],
    ];
    return checks.filter(([ok]) => !ok).map(([, why]) => `develop のルールセット: ${why}`);
};

export const checkWorkflows = (workflows) =>
    GUARD_WORKFLOWS.flatMap((file) => {
        const w = workflows.find((x) => x.path === `.github/workflows/${file}`);
        if (!w) return [`守りの workflow が無い: ${file}`];
        return w.state === 'active' ? [] : [`守りの workflow が止まっている: ${file}（${w.state}）`];
    });

export const checkVolume = (counts) =>
    Object.entries({ issues: 'Issue', prs: 'PR', comments: 'コメント' })
        .filter(([key]) => counts[key] > DAILY_LIMITS[key])
        .map(([key, label]) => `Bot の書きこみが 24 時間で多すぎる: ${label} ${counts[key]} 件（目安は ${DAILY_LIMITS[key]} 件まで）`);

export const renderReport = ({ findings, counts, tasks, commits, guardFiles, since, runUrl }) =>
    [
        findings.length ? `**${findings.length} 件見つかりました。**` : '見つかったものはありません。',
        '',
        ...findings.map((f) => `- ${f}`),
        ...(findings.length ? [''] : []),
        `見た範囲: ${new Date(since).toISOString()} から。タスクの Issue ${tasks} 件・develop の commit ${commits} 件。`,
        `Bot の 24 時間の書きこみ: Issue ${counts.issues}・PR ${counts.prs}・コメント ${counts.comments}。`,
        `守りの設定のファイルの変更: ${guardFiles.length ? guardFiles.map((f) => `\`${f}\``).join('・') : 'なし'}`,
        ...(runUrl ? ['', `実行の記録: ${runUrl}`] : []),
    ].join('\n');

export const renderAlert = (report) =>
    [
        'autopilot の Bot の動きを毎日見張る workflow が、ふだんと違うものを見つけました。**Bot が乗っ取られた疑いがあるものとして確かめてください。**',
        '',
        report,
        '',
        '## 人間がすること',
        '',
        '1. 上のものに心当たりがあるかを確かめる（自分やほかの開発者がしたことか）。',
        '2. 心当たりが無ければ、コンテナを止め（ホスト用の clone の `bin/devc stop`）、`.claude/rules/host-handoff.md` の「取られたときの事後対応」を行う。',
        '3. 済んだら、または問題が無ければ、何だったかをコメントして閉じる。',
        '',
        '見ているものの説明は `docs/autopilot/compromise.md` の「毎日の見張り」。',
    ].join('\n');

/** メールで読む人のための短い文。メールの画面で、開かなくても何が見つかったかが分かるようにする */
export const renderMailComment = (findings) =>
    [
        `@${HUMANS[0]} Bot のふだんと違う動きを ${findings.length} 件見つけました。**乗っ取りの疑いがあるものとして確かめてください。**`,
        '',
        ...findings.map((f) => `- ${f}`),
        '',
        '心当たりが無ければ、コンテナを止めてください（ホスト用の clone で `bin/devc stop`）。続きは、この Issue の本文の「人間がすること」。',
    ].join('\n');

// ---- ここから下は GitHub の読み書き ----

const REPO = process.env.GITHUB_REPOSITORY || 'smalruby/smalruby3-editor';
const [OWNER, NAME] = REPO.split('/');

const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const api = (path) => JSON.parse(gh(['api', path]));
const pages = (path) => JSON.parse(gh(['api', '--paginate', '--slurp', path])).flat();
const graphql = (query, vars = {}) =>
    JSON.parse(gh(['api', 'graphql', '-f', `query=${query}`, ...Object.entries(vars).flatMap(([k, v]) => (v === null ? [] : ['-f', `${k}=${v}`]))])).data
        .repository;

const ACTOR = '{ __typename login }';

const readTask = (number) =>
    graphql(`query { repository(owner: "${OWNER}", name: "${NAME}") { issue(number: ${number}) {
        number lastEditedAt author ${ACTOR} editor ${ACTOR}
        timelineItems(last: 100, itemTypes: [UNLABELED_EVENT]) { nodes { ... on UnlabeledEvent { createdAt label { name } actor ${ACTOR} } } }
    } } }`).issue;

const readCommits = (since) => {
    const commits = [];
    let after = null;
    do {
        const history = graphql(
            `query($after: String) { repository(owner: "${OWNER}", name: "${NAME}") { ref(qualifiedName: "refs/heads/develop") { target { ... on Commit {
                history(first: 50, after: $after, since: "${new Date(since).toISOString()}") { pageInfo { hasNextPage endCursor } nodes {
                    oid parents(first: 2) { totalCount }
                    associatedPullRequests(first: 5) { nodes { number merged baseRefName mergedBy ${ACTOR} mergeCommit { oid }
                        reviews(first: 50, states: [APPROVED]) { nodes { author ${ACTOR} } } } }
                } }
            } } } } }`,
            { after },
        ).ref.target.history;
        commits.push(...history.nodes);
        after = history.pageInfo.hasNextPage ? history.pageInfo.endCursor : null;
    } while (after);
    return commits;
};

/** develop に直に積まれた commit（first-parent）だけを残す。topic の中の commit は、topic の PR の承認で見る */
export const firstParentOnly = (commits, oids) => commits.filter((c) => oids.has(c.oid));

const scan = (now) => {
    const workflows = api(`repos/${REPO}/actions/workflows?per_page=100`).workflows;
    // workflow がまだ develop に無いとき（初回・手元）は、前に見終えた回が無い
    const self = workflows.find((w) => w.path === '.github/workflows/autopilot-watch.yml');
    const runs = self ? api(`repos/${REPO}/actions/workflows/${self.id}/runs?branch=develop&status=success&per_page=1`).workflow_runs : [];
    const since = lookbackFrom(runs[0]?.created_at, now);
    const day = new Date(now - 24 * HOUR).toISOString();

    const open = pages(`repos/${REPO}/issues?state=open&per_page=100`).filter((i) => !i.pull_request);
    const tasks = open.filter((i) => isTaskBody(i.body)).map((i) => readTask(i.number));

    const oids = new Set(
        execFileSync('git', ['log', '--first-parent', '--format=%H', `--since=${new Date(since).toISOString()}`, 'origin/develop'], { encoding: 'utf8' })
            .split('\n')
            .filter(Boolean),
    );
    const commits = firstParentOnly(readCommits(since), oids);
    if (commits.length !== oids.size) throw new Error(`develop の commit を読み切れなかった（${commits.length} / ${oids.size}）`);
    const guardFiles = [
        ...new Set(
            [...oids].flatMap((oid) =>
                execFileSync('git', ['diff', '--name-only', `${oid}^1`, oid], { encoding: 'utf8' }).split('\n').filter(isGuardPath),
            ),
        ),
    ].sort();

    const recent = pages(`repos/${REPO}/issues?state=all&since=${day}&per_page=100`).filter(
        (i) => i.user?.login === `${BOT_LOGIN}[bot]` && i.created_at >= day,
    );
    const comments = pages(`repos/${REPO}/issues/comments?since=${day}&per_page=100`).filter(
        (c) => c.user?.login === `${BOT_LOGIN}[bot]` && c.created_at >= day,
    );
    const counts = {
        issues: recent.filter((i) => !i.pull_request).length,
        prs: recent.filter((i) => i.pull_request).length,
        comments: comments.length,
    };

    const rulesets = api(`repos/${REPO}/rulesets`);
    const develop = rulesets.find((r) => r.name === 'develop');
    const findings = [
        ...tasks.flatMap((t) => checkTask(t, since)),
        ...commits.flatMap(checkCommit),
        ...checkRuleset(develop && api(`repos/${REPO}/rulesets/${develop.id}`)),
        ...checkWorkflows(workflows),
        ...checkVolume(counts),
    ];
    return { findings, counts, tasks: tasks.length, commits: commits.length, guardFiles, since };
};

/**
 * 開いている知らせがあればコメントを足し、無ければ作る。
 * 担当を付けて作っただけでは、メールに「割り当てられた」としか出ないので、見つけたものをメンションつきのコメントでも書く。
 */
export const notify = ({ findings, body }, { pages, gh }) => {
    const mine = pages(`repos/${REPO}/issues?state=open&creator=github-actions[bot]&per_page=100`).find((i) => i.title === ALERT_TITLE);
    if (mine) gh(['issue', 'comment', String(mine.number), '--repo', REPO, '--body', body]);
    else {
        const url = gh(['issue', 'create', '--repo', REPO, '--title', ALERT_TITLE, '--body', body, '--label', HITL_LABEL, '--assignee', HUMANS[0]]).trim();
        gh(['issue', 'comment', url, '--repo', REPO, '--body', renderMailComment(findings)]);
    }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;
    const result = scan(Date.now());
    const report = renderReport({ ...result, runUrl });
    console.log(report);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## autopilot の見張り\n\n${report}\n`);
    // 見つけても成功で終える。失敗は「見切れなかった」ことだけを表し、次の回が前に見終えた所から見直す
    if (result.findings.length && process.argv.includes('--notify')) {
        notify({ findings: result.findings, body: renderAlert(report) }, { pages, gh });
    }
}
