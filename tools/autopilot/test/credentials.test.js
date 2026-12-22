'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/credentials');
const CIO = require('../src/credentials-io');

const NOW = Date.parse('2026-12-10T00:00:00Z');
const DAY = C.DAY_MS;

test('parseTokenExpirationHeader: 頭の書き方の揺れを読み、本文は見ない', () => {
    const out = 'HTTP/2.0 200 OK\nContent-Type: application/json\nGithub-Authentication-Token-Expiration: 2027-03-01 09:00:00 +0900\n\n{"x":1}';
    assert.equal(C.parseTokenExpirationHeader(out), Date.parse('2027-03-01T00:00:00Z'));
    assert.equal(C.parseTokenExpirationHeader('HTTP/2.0 200 OK\ngithub-authentication-token-expiration: 2027-03-01 00:00:00 UTC\n\n'),
        Date.parse('2027-03-01T00:00:00Z'));
    assert.equal(C.parseTokenExpirationHeader('HTTP/2.0 200 OK\nX: y\n\ngithub-authentication-token-expiration: 2027-03-01 00:00:00 UTC'), null);
    assert.equal(C.parseTokenExpirationHeader('HTTP/2.0 200 OK\ngithub-authentication-token-expiration: nonsense\n\n'), null);
    assert.equal(C.parseTokenExpirationHeader(''), null);
});

test('isOkResponseHead', () => {
    assert.equal(C.isOkResponseHead('HTTP/2.0 200 OK\nA: b'), true);
    assert.equal(C.isOkResponseHead('HTTP/1.1 401 Unauthorized'), false);
    assert.equal(C.isOkResponseHead('{"x":1}'), false);
});

test('parseRotatedAt: 日付だけ・時刻つき・コメント行', () => {
    assert.equal(C.parseRotatedAt('2026-12-01\n'), Date.parse('2026-12-01T00:00:00Z'));
    assert.equal(C.parseRotatedAt('# rotated\n2026-12-01T10:00:00+09:00'), Date.parse('2026-12-01T01:00:00Z'));
    assert.equal(C.parseRotatedAt('yesterday'), null);
    assert.equal(C.parseRotatedAt(''), null);
});

test('daysLeft / stageForDays: 14 日・7 日・0 日を切ったら段が進む', () => {
    assert.equal(C.daysLeft(NOW + 14 * DAY, NOW), 14);
    assert.equal(C.daysLeft(NOW + 13.5 * DAY, NOW), 13);
    assert.equal(C.daysLeft(NOW - 1, NOW), -1);
    assert.equal(C.stageForDays(14), 'none');
    assert.equal(C.stageForDays(13), 'notice');
    assert.equal(C.stageForDays(7), 'notice');
    assert.equal(C.stageForDays(6), 'week');
    assert.equal(C.stageForDays(1), 'week');
    assert.equal(C.stageForDays(0), 'expired');
    assert.equal(C.stageForDays(-3), 'expired');
});

test('buildExpiryReport: rotated-at を優先し、無ければ鍵のファイルの更新日時 + 90 日', () => {
    const r = C.buildExpiryReport({
        bot: { rotatedAtMs: NOW - 80 * DAY, keyMtimeMs: NOW - 200 * DAY },
        pat: { expiresMs: NOW + 30 * DAY },
    }, NOW);
    assert.deepEqual(r.credentials.map((c) => [c.id, c.status, c.source, c.daysLeft]),
        [['bot-key', 'ok', 'rotated-at', 10], ['read-pat', 'ok', 'api-header', 30]]);
    assert.equal(r.credentials[0].expiresAt, '2026-12-20');
    const r2 = C.buildExpiryReport({ bot: { keyMtimeMs: NOW - 85 * DAY }, pat: { noExpiry: true } }, NOW);
    assert.deepEqual(r2.credentials.map((c) => [c.status, c.source || null]), [['ok', 'key-mtime'], ['no-expiry', null]]);
    const r3 = C.buildExpiryReport({ bot: {}, pat: { unknown: 'x' } }, NOW);
    assert.deepEqual(r3.credentials.map((c) => c.status), ['unknown', 'unknown']);
    assert.match(C.formatExpiryText(r), /Bot の鍵\t2026-12-20\t残り 10 日/);
});

const report = (botDays, patDays) => ({ credentials: [
    { id: 'bot-key', name: 'Bot の鍵', status: 'ok', source: 'rotated-at', expiresAt: '2027-03-01', daysLeft: botDays },
    { id: 'read-pat', name: '読むだけの PAT', status: 'ok', source: 'api-header', expiresAt: '2027-03-05', daysLeft: patDays },
] });

test('credentialAlertPlan: 14 日を切ったら Issue を作る。両方なら題名に両方', () => {
    assert.equal(C.credentialAlertPlan(report(30, 40), null).action, 'none');
    const p = C.credentialAlertPlan(report(13, 12), null, { assignee: 'alice' });
    assert.equal(p.action, 'create');
    assert.equal(p.stage, 'notice');
    assert.equal(p.title, 'chore(security): 読むだけの PATとBot の鍵を取り替える（2027-03）');
    assert.match(p.body, /^<!-- autopilot-credential-rotation assignee=alice -->/);
    assert.match(p.body, /\/rotate-credentials/);
    const one = C.credentialAlertPlan(report(10, 60), null);
    assert.equal(one.title, 'chore(security): Bot の鍵を取り替える（2027-03）');
    assert.deepEqual(one.due.map((c) => c.id), ['bot-key']);
});

const BOT_USER = () => ({ login: require('../src/phases').getAutopilotBot().login, type: 'Bot' });
/** 知らせた段を、Issue の本文と Bot のコメントから読み戻す（daemon と同じ道） */
const openOf = (issue, body, ...comments) => ({ issue, notices: C.credentialNotices(body, comments.map((c) => ({ body: c, user: BOT_USER() }))) });

test('credentialAlertPlan: 開いた Issue があれば作らず、7 日・0 日を切ったときだけ 1 度コメントする（知らせた段は目印から読む・#4646）', () => {
    const made = C.credentialAlertPlan(report(10, 60), null, { assignee: 'alice' });
    const open = openOf(42, made.body);
    assert.equal(C.credentialAlertPlan(report(9, 60), open).action, 'none');
    const w = C.credentialAlertPlan(report(6, 60), open);
    assert.equal(w.action, 'comment');
    assert.equal(w.issue, 42);
    assert.match(w.comment, /^<!-- autopilot-credential-notice /);
    assert.match(w.comment, /7 日を切りました/);
    // 同じ段で 2 度書かない
    const week = openOf(42, made.body, w.comment);
    assert.equal(C.credentialAlertPlan(report(5, 60), week).action, 'none');
    const e = C.credentialAlertPlan(report(0, 60), week);
    assert.match(e.comment, /期限が来ました/);
    assert.equal(C.credentialAlertPlan(report(-2, 60), openOf(42, made.body, w.comment, e.comment)).action, 'none');
    // 7 日を切った状態で初めて見つけたら、作るだけ（コメントは足さない）
    const late = C.credentialAlertPlan(report(3, 60), null);
    assert.equal(late.action, 'create');
    assert.equal(C.credentialAlertPlan(report(2, 60), openOf(43, late.body)).action, 'none');
});

test('credentialAlertPlan: 開いた Issue の対象でないものが 14 日を切ったら、それだけを 1 度コメントする', () => {
    const made = C.credentialAlertPlan(report(10, 60), null);
    const n = C.credentialAlertPlan(report(10, 12), openOf(42, made.body));
    assert.equal(n.action, 'comment');
    assert.match(n.comment, /\n読むだけの PATの期限まで 14 日を切りました。/);
    const both = openOf(42, made.body, n.comment);
    assert.equal(C.credentialAlertPlan(report(9, 11), both).action, 'none');
    // Bot の鍵が先に進んでいても、PAT が 7 日を切ったら知らせる
    const bot = C.credentialAlertPlan(report(5, 10), both);
    const up = C.credentialAlertPlan(report(4, 6), openOf(42, made.body, n.comment, bot.comment));
    assert.match(up.comment, /\n読むだけの PATの期限まで 7 日を切りました。/);
});

test('credentialAlertPlan: 取り替えて期限が変わったものは、前に知らせた段を引きずらない', () => {
    const made = C.credentialAlertPlan(report(3, 60), null);
    const renewed = report(13, 60);
    renewed.credentials[0].expiresAt = '2027-06-01';
    const p = C.credentialAlertPlan(renewed, openOf(42, made.body));
    assert.equal(p.action, 'comment');
    assert.match(p.comment, /14 日を切りました/);
});

test('credentialNotices: Bot が書いた目印だけを信じる。目印の無い古い Issue は、14 日の知らせまでは済んだとみなす', () => {
    const forged = { body: '<!-- autopilot-credential-notice stages=bot-key:expired@2027-03-01 -->', user: { login: 'mallory', type: 'User' } };
    const made = C.credentialAlertPlan(report(10, 60), null);
    assert.deepEqual(C.credentialNotices(made.body, [forged]), { 'bot-key': { stage: 'notice', expiresAt: '2027-03-01' } });
    assert.equal(C.credentialNotices('<!-- autopilot-credential-rotation -->\n\n## 目的', []), null);
    const old = { issue: 42, notices: null };
    assert.equal(C.credentialAlertPlan(report(10, 12), old).action, 'none');
    assert.equal(C.credentialAlertPlan(report(6, 12), old).action, 'comment');
});

test('pickCredentialAlertIssue: 同じ担当の目印で、Bot が作った開いたものだけを選ぶ', () => {
    const bot = BOT_USER();
    const marker = C.credentialAlertMarker('alice');
    assert.equal(C.pickCredentialAlertIssue([
        { number: 10, firstLine: marker, user: bot },
        { number: 12, firstLine: marker, user: bot, state: 'open' },
        { number: 16, firstLine: marker, user: bot, state: 'closed' },
        { number: 13, firstLine: marker, user: { login: bot.login, type: 'User' } }, // なりすまし
        { number: 14, firstLine: C.credentialAlertMarker('bob'), user: bot }, // ほかの担当
        { number: 15, firstLine: null, user: bot },
    ], 'alice'), 12);
    assert.equal(C.pickCredentialAlertIssue([], 'alice'), null);
});

test('credentialAlertPlan: 期限が分からないもの・期限の無いものは知らせない', () => {
    const r = { credentials: [{ id: 'read-pat', name: '読むだけの PAT', status: 'unknown', reason: 'x' }] };
    assert.equal(C.credentialAlertPlan(r, null).action, 'none');
});

test('collectPatFacts: トークンが無ければ問い合わせない。頭から期限を読む', async () => {
    let called = 0;
    const gh = async (args, token) => {
        called += 1;
        assert.deepEqual(args, ['api', '--include', 'rate_limit']);
        assert.equal(token, 'dummy-token');
        return 'HTTP/2.0 200 OK\ngithub-authentication-token-expiration: 2027-03-01 00:00:00 UTC\n\n{}';
    };
    assert.match((await CIO.collectPatFacts({ env: {} }, { gh })).unknown, /GH_TOKEN/);
    assert.equal(called, 0);
    assert.deepEqual(await CIO.collectPatFacts({ env: { GH_TOKEN: 'dummy-token' } }, { gh }),
        { expiresMs: Date.parse('2027-03-01T00:00:00Z') });
    const noHeader = async () => 'HTTP/2.0 200 OK\nA: b\n\n{}';
    assert.deepEqual(await CIO.collectPatFacts({ env: { GH_TOKEN: 't' } }, { gh: noHeader }), { noExpiry: true });
    const fail = async () => { throw new Error('secret-ish ghp_xxx'); };
    const r = await CIO.collectPatFacts({ env: { GH_TOKEN: 't' } }, { gh: fail });
    assert.ok(r.unknown && !r.unknown.includes('ghp_'));
});

test('projectGh: 読むだけの PAT の頭を読むので、Bot へ切りかえない（exactToken）', async () => {
    const project = require('../src/project');
    const orig = project.gh;
    const seen = [];
    project.gh = async (args, opts) => { seen.push(opts); return ''; };
    try {
        await CIO.projectGh(['api', '--include', 'rate_limit'], 'dummy-token');
    } finally {
        project.gh = orig;
    }
    assert.deepEqual(seen, [{ token: 'dummy-token', caller: 'credentialExpiry', exactToken: true }]);
});

test('collectBotFacts: rotated-at → 鍵のファイルの更新日時。鍵の中身は読まない', () => {
    const reads = [];
    const readFile = (f) => { reads.push(f); if (f.endsWith('rotated-at')) return '2026-12-01\n'; throw new Error('no'); };
    const stat = () => ({ mtimeMs: 123 });
    assert.deepEqual(CIO.collectBotFacts({ home: '/h' }, { readFile, stat }), { rotatedAtMs: Date.parse('2026-12-01T00:00:00Z') });
    const noRotated = (f) => { reads.push(f); throw new Error('ENOENT'); };
    assert.deepEqual(CIO.collectBotFacts({ home: '/h' }, { readFile: noRotated, stat }), { keyMtimeMs: 123 });
    assert.ok(reads.every((f) => !f.endsWith('.pem')));
    assert.ok(CIO.collectBotFacts({ home: '/h' }, { readFile: noRotated, stat: () => { throw new Error('x'); } }).unknown);
});
