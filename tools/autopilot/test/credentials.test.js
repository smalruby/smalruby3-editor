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

test('credentialAlertPlan: 開いた Issue があれば作らず、7 日・0 日を切ったときだけ 1 度コメントする', () => {
    const prev = { issue: 42, stage: 'notice' };
    assert.equal(C.credentialAlertPlan(report(10, 60), prev, { issueOpen: true }).action, 'none');
    const w = C.credentialAlertPlan(report(6, 60), prev, { issueOpen: true });
    assert.equal(w.action, 'comment');
    assert.equal(w.issue, 42);
    assert.deepEqual(w.record, { issue: 42, stage: 'week', ids: ['bot-key'] });
    assert.match(w.comment, /7 日を切りました/);
    // 同じ段で 2 度書かない
    assert.equal(C.credentialAlertPlan(report(5, 60), w.record, { issueOpen: true }).action, 'none');
    const e = C.credentialAlertPlan(report(0, 60), w.record, { issueOpen: true });
    assert.equal(e.action, 'comment');
    assert.match(e.comment, /期限が来ました/);
    assert.equal(C.credentialAlertPlan(report(-2, 60), e.record, { issueOpen: true }).action, 'none');
    // 7 日を切った状態で初めて見つけたら、作るだけ（コメントは足さない）
    const c = C.credentialAlertPlan(report(3, 60), null);
    assert.equal(c.action, 'create');
    assert.deepEqual(c.record, { stage: 'week', ids: ['bot-key'] });
    // 前の Issue が閉じていれば作り直す
    assert.equal(C.credentialAlertPlan(report(6, 60), prev, { issueOpen: false }).action, 'create');
    // 取り替えて期限が延びたら記録を消す
    assert.deepEqual(C.credentialAlertPlan(report(90, 60), prev, { issueOpen: true }).record, null);
});

test('credentialAlertPlan: 開いた Issue の対象でないものが 14 日を切ったら 1 度だけコメントする。取り替えで段が下がったら記録も下げる', () => {
    // Bot の鍵で作った Issue が開いたまま、読むだけの PAT も 14 日を切った
    const prev = { issue: 42, stage: 'notice', ids: ['bot-key'] };
    const n = C.credentialAlertPlan(report(10, 12), prev, { issueOpen: true });
    assert.equal(n.action, 'comment');
    assert.match(n.comment, /^読むだけの PATの期限まで 14 日を切りました。/);
    assert.deepEqual(n.record, { issue: 42, stage: 'notice', ids: ['bot-key', 'read-pat'] });
    assert.equal(C.credentialAlertPlan(report(9, 11), n.record, { issueOpen: true }).action, 'none');
    // Bot の鍵が 7 日を切って知らせたあと、取り替えた。PAT がそのあと 7 日を切ったら、もう一度知らせる
    const weekBot = { issue: 42, stage: 'week', ids: ['bot-key', 'read-pat'] };
    const down = C.credentialAlertPlan(report(90, 10), weekBot, { issueOpen: true });
    assert.equal(down.action, 'none');
    assert.deepEqual(down.record, { issue: 42, stage: 'notice', ids: ['read-pat'] });
    const up = C.credentialAlertPlan(report(90, 6), down.record, { issueOpen: true });
    assert.equal(up.action, 'comment');
    assert.match(up.comment, /^読むだけの PATの期限まで 7 日を切りました。/);
    // 古い形の記録（ids が無い）は、対象を新しいとみなさない
    assert.equal(C.credentialAlertPlan(report(10, 12), { issue: 42, stage: 'notice' }, { issueOpen: true }).action, 'none');
});

test('pickCredentialAlertIssue: 同じ担当の目印で、Bot が作ったものだけを選ぶ', () => {
    const P = require('../src/phases');
    const bot = { login: P.getAutopilotBot().login, type: 'Bot' };
    const marker = C.credentialAlertMarker('alice');
    assert.equal(C.pickCredentialAlertIssue([
        { number: 10, firstLine: marker, user: bot },
        { number: 12, firstLine: marker, user: bot },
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
