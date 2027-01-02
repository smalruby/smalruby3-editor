'use strict';
/** host-turn-io.test.js — ホストの様子を板に載せる所・1 件の見直し・題名を隠す所（#6032）。GitHub の I/O は差し替える。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { refreshBoard, handOverToHost } = require('../src/daemon');
const { checkHostTurn } = require('../src/host-turn-http');
const { hideOutsideTitles, getHostThreads, getHostOthers } = require('../src/project');
const { restItemToGhItem } = require('../src/project-rest');
const { hostMark, OUTSIDE_TITLE, UNKNOWN_TITLE } = require('../src/host-turn');
const { HITL_LABEL } = require('../src/phases');
const { HOST_ONLY_LABEL, outsideBlockBody } = require('../src/outside-text');

const H = 3600_000;
const T = Date.parse('2027-01-01T00:00:00Z');
const at = (h) => new Date(T + h * H).toISOString();
const BOT = { __typename: 'Bot', login: 'smalruby3-editor-bot', databaseId: 297607354 };
const ME = { __typename: 'User', login: 'takao' };
const EVE = { __typename: 'User', login: 'eve' };
const say = (author, body, h) => ({ author, body, createdAt: at(h), lastEditedAt: null, url: `https://x/${h}` });
const stop = (findings = [{ number: 7, login: 'eve', what: 'コメント' }]) => say(BOT, outsideBlockBody(7, 'o/r', findings), 0);
const thread = (comments, o = {}) => ({ number: 7, state: 'OPEN', author: ME, createdAt: at(-9), labels: { nodes: [{ name: HOST_ONLY_LABEL }, { name: HITL_LABEL }] },
    comments: { nodes: comments }, timelineItems: { nodes: [{ __typename: 'LabeledEvent', createdAt: at(0), label: { name: HOST_ONLY_LABEL } }] },
    closedByPullRequestsReferences: { nodes: [] }, headPrs: [], branchAt: null, ...o });
function daemon(item = {}) {
    const env = { now: T + H, reads: [], others: [], threads: async () => ({}), perms: async () => ({ takao: 'admin', eve: 'read' }),
        item: { issue: 7, itemId: 'I7', status: 'Blocked', kind: 'Issue', hitlLabel: true, labels: [HOST_ONLY_LABEL, HITL_LABEL], assignees: ['me'], title: 't', ...item } };
    env.cfg = { repo: 'o/r', owner: 'o', project: 4, assignee: 'me', statusOrder: [], now: () => env.now, settings: { hostStaleMinutes: 1440 } };
    env.state = { running: new Map() };
    env.deps = { token: 't', getHostThreads: async (r, n) => { env.reads.push(n); return env.threads(); }, getHostOthers: async (r, n) => { env.reads.push(['other', ...n]); return env.others; },
        resolvePermissions: (...a) => env.perms(...a) };
    env.refresh = async () => {
        await refreshBoard(env.cfg, env.state, () => {}, { ...env.deps, forceFetch: true, listItems: async () => [env.item], getBoardEnrichment: async () => ({}),
            listHeadPrs: async () => [], getViewOrder: async () => [], getHitlActivity: async () => ({}), getIssueBody: async () => '' });
        return env.state.board.items[0].host;
    };
    env.check = () => checkHostTurn({ cfg: env.cfg, state: env.state, log() {} }, 7, env.deps);
    return env;
}

test('板に様子が載る。ホストの手が要るものが無ければ、GitHub を読まない', async () => {
    const d = daemon();
    d.threads = async () => ({ 7: thread([stop(), say(ME, '直して', 0.5)]) });
    const h = await d.refresh();
    assert.deepStrictEqual([h.state, h.comment.text], ['stopped', '直して']);
    assert.deepStrictEqual(d.reads, [[7]]);
    d.item = { ...d.item, status: 'Sprint Backlog', hitlLabel: false, labels: [] };
    assert.strictEqual(await d.refresh(), null);
    assert.strictEqual(d.reads.length, 1);
});

test('外の人の文がほかの PR にあれば、そこへの新しい書きこみにも気づく', async () => {
    const d = daemon();
    d.threads = async () => ({ 7: thread([stop([{ number: 50, login: 'eve', what: '本文' }]), say(ME, '直して', 0.5)]) });
    d.others = [{ __typename: 'PullRequest', number: 50, author: EVE, lastEditedAt: at(0.8), comments: { nodes: [] }, reviews: { nodes: [] } }];
    const h = await d.refresh();
    assert.deepStrictEqual([h.reread, h.outsideAt, h.findings[0].pr], [true, T + 0.8 * H, true]);
    assert.deepStrictEqual(d.reads[1], ['other', 50]);
});

test('読めないあいだは前の様子のまま。時計で止まったとは言わない（D38）。権限を確かめられないときも同じ', async () => {
    const d = daemon({ status: 'In Progress', hitlLabel: false, labels: [HOST_ONLY_LABEL] });
    d.threads = async () => ({ 7: thread([stop(), say(BOT, hostMark('working'), 0.5)]) });
    assert.strictEqual((await d.refresh()).state, 'working');
    d.now = T + 40 * H;
    const ok = d.perms;
    d.perms = async () => { throw new Error('502'); };
    assert.strictEqual((await d.refresh()).state, 'working');
    d.perms = ok;
    assert.strictEqual((await d.refresh()).state, 'stale');
});

test('読めないあいだも、会話からしか分からないもの（人間の push）の行は消えない', async () => {
    const d = daemon({ labels: [HITL_LABEL] });
    d.threads = async () => ({ 7: thread([say(BOT, '<!-- autopilot-protected-diff -->\n差分', 0)], { timelineItems: { nodes: [] } }) });
    assert.strictEqual((await d.refresh()).kind, 'push');
    d.threads = async () => { throw new Error('down'); };
    assert.strictEqual((await d.refresh()).kind, 'push');
    d.item = { ...d.item, hitlLabel: false, labels: [] };
    assert.strictEqual(await d.refresh(), null);
});

test('ホストに渡した直後から、板の読み直しを待たずに札が付く', async () => {
    const d = daemon({ status: 'In Progress', hitlLabel: false, labels: [] });
    await d.refresh();
    await handOverToHost(d.item, [{ number: 7, login: 'eve', what: 'コメント', secret: '原文' }], d.cfg, d.state, () => {}, {
        botToken: async () => 't', readToken: async () => 't', listIssueComments: async () => [], addLabel: async () => {}, clearAiStatus: async () => {}, markBlocked: async () => {} });
    const x = d.state.board.items[0];
    assert.deepStrictEqual([x.status, x.hitl, x.host.state, x.host.findings], ['Blocked', true, 'stopped', [{ number: 7, login: 'eve', what: 'コメント' }]]);
});

test('案内からの見直し: 送ったコメント・閉じた Issue・外れた 🙋 に気づき、板に映す（D1）', async () => {
    const d = daemon();
    d.threads = async () => ({ 7: thread([stop()]) });
    await d.refresh();
    d.threads = async () => ({ 7: thread([stop(), say(ME, '直して', 0.5)]) });
    const r = await d.check();
    assert.deepStrictEqual([r.status, r.body.host.comment.text, d.state.board.items[0].host.comment.text], [200, '直して', '直して']);
    d.threads = async () => ({ 7: thread([stop()], { labels: { nodes: [{ name: HOST_ONLY_LABEL }] },
        projectItems: { nodes: [{ project: { number: 9 }, fieldValueByName: { name: 'Done' } }, { project: { number: 4 }, fieldValueByName: { name: 'In Progress' } }] } }) });
    await d.check();
    assert.deepStrictEqual((({ status, hitl, host }) => [status, hitl, host.state])(d.state.board.items[0]), ['In Progress', false, 'working']);
    d.threads = async () => ({ 7: thread([stop()], { state: 'CLOSED' }) });
    assert.strictEqual((await d.check()).body.closed, true);
    assert.deepStrictEqual((({ status, host }) => [status, host])(d.state.board.items[0]), ['Close', null]);
});

test('見直しで GitHub を読めなければ 502 を返し、板は変えない', async () => {
    const d = daemon();
    d.threads = async () => ({ 7: thread([stop()]) });
    await d.refresh();
    d.threads = async () => { throw new Error('down'); };
    assert.strictEqual((await d.check()).status, 502);
    assert.strictEqual(d.state.board.items[0].host.state, 'stopped');
    assert.strictEqual((await checkHostTurn({ cfg: d.cfg, state: d.state, log() {} }, 'x', d.deps)).status, 400);
    assert.strictEqual((await checkHostTurn({ cfg: d.cfg, state: d.state, log() {} }, 8, d.deps)).status, 404);
});

test('D34: 一覧の題名は、外の人が作ったものだけ隠す。権限を確かめられなければ見せない', async () => {
    const raw = (n, login) => restItemToGhItem({ node_id: `I${n}`, content: { number: n, title: `t${n}`, user: { login, type: 'User', id: n }, repository_url: 'https://api.github.com/repos/o/r' } }).content;
    const items = [raw(1, 'takao'), raw(2, 'eve'), raw(3, 'zoe')].map((c) => ({ issue: c.number, title: c.title, author: c.author, repo: c.repo }));
    const resolvePermissions = async (repo, [u]) => { assert.strictEqual(repo, 'o/r'); if (u.login === 'zoe') throw new Error('502'); return { takao: 'admin', eve: null }; };
    assert.deepStrictEqual((await hideOutsideTitles(items, 't', { resolvePermissions })).map((x) => x.title), ['t1', OUTSIDE_TITLE, UNKNOWN_TITLE]);
});

test('親の題名も、隠したあとの一覧から取る', async () => {
    const d = daemon({ labels: [], hitlLabel: false, status: 'Sprint Backlog' });
    await refreshBoard(d.cfg, d.state, () => {}, { ...d.deps, forceFetch: true, listItems: async () => [d.item, { issue: 1, title: OUTSIDE_TITLE, status: 'Backlog', labels: [], assignees: [] }],
        getBoardEnrichment: async () => ({ 7: { subIssues: { total: 0, completed: 0 }, prs: [{ number: 2, state: 'OPEN' }], parent: { number: 1, title: '外の人の題名' } } }),
        listHeadPrs: async () => [], getViewOrder: async () => [], getHitlActivity: async () => ({}), getIssueBody: async () => '' });
    assert.deepStrictEqual(d.state.board.items[0].parent, { number: 1, epic: false, title: OUTSIDE_TITLE });
});

test('会話の読み取りは、1 回の問い合わせにまとめる', async () => {
    const calls = [];
    const gh = async (args, o) => { calls.push(o.caller); return JSON.stringify({ data: { repository: { i7: { number: 7 }, h7: { nodes: [null, { number: 9 }] }, b7: { target: { committedDate: at(1) } }, i8: null } } }); };
    const r = await getHostThreads('o/r', [7, 8], 't', { gh });
    assert.deepStrictEqual([calls, r[7].headPrs, r[7].branchAt, 8 in r], [['getHostThreads'], [{ number: 9 }], at(1), false]);
});

test('止めた元の PR が GitHub から消えていても（書いた人が凍結されたなど）、ほかの番号は読める。ほかの失敗は投げる', async () => {
    const fail = (data, type) => async () => { throw Object.assign(new Error('gh: failed'), { stdout: JSON.stringify({ data: data && { repository: data }, errors: [{ type }] }) }); };
    assert.deepStrictEqual(await getHostOthers('o/r', [50, 51], 't', { gh: fail({ o50: null, o51: { number: 51 } }, 'NOT_FOUND') }), [{ number: 51 }]);
    assert.deepStrictEqual(Object.keys(await getHostThreads('o/r', [7, 8], 't', { gh: fail({ i7: { number: 7 }, i8: null }, 'NOT_FOUND') })), ['7']);
    await assert.rejects(getHostOthers('o/r', [50], 't', { gh: fail({ o50: null }, 'FORBIDDEN') }));
    await assert.rejects(getHostThreads('o/r', [7], 't', { gh: fail(null, 'RATE_LIMITED') }));
    await assert.rejects(getHostThreads('o/r', [7], 't', { gh: async () => { throw new Error('down'); } }));
});

test('D34: 作った人の分からない Issue（消えたアカウント）の題名も見せない', async () => {
    const c = restItemToGhItem({ node_id: 'I1', content: { number: 1, title: 't1', user: null, repository_url: 'https://api.github.com/repos/o/r' } }).content;
    const [x] = await hideOutsideTitles([{ issue: 1, title: c.title, author: c.author, repo: c.repo }], 't', { resolvePermissions: async () => ({}) });
    assert.strictEqual(x.title, UNKNOWN_TITLE);
});
