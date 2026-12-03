'use strict';
// SSO の再接続で、コンテナ用でないユーザー（管理者）が入ったらログアウトして知らせる（#2927）
const test = require('node:test');
const assert = require('node:assert');

const {
    DEFAULT_SSO_EXPECTED_ROLE,
    ssoExpectedRoleFrom,
    ssoRoleFromArn,
    ssoIdentityVerdict,
    ssoCheckAction,
    ssoWrongUserMessage,
    authNoticeKind,
} = require('../src/phases');

const ARN_OK = 'arn:aws:sts::007325983811:assumed-role/AWSReservedSSO_SmalrubyBotKeyReader_0123456789abcdef/smalruby-devcontainer';
const ARN_ADMIN = 'arn:aws:sts::007325983811:assumed-role/AWSReservedSSO_AdministratorAccess_fedcba9876543210/admin';

test('ssoExpectedRoleFrom: 既定は SmalrubyBotKeyReader、空・off で確かめない', () => {
    assert.equal(DEFAULT_SSO_EXPECTED_ROLE, 'SmalrubyBotKeyReader');
    assert.equal(ssoExpectedRoleFrom(undefined), 'SmalrubyBotKeyReader');
    assert.equal(ssoExpectedRoleFrom(null), 'SmalrubyBotKeyReader');
    assert.equal(ssoExpectedRoleFrom(' MyRole '), 'MyRole');
    assert.equal(ssoExpectedRoleFrom(''), null);
    assert.equal(ssoExpectedRoleFrom('off'), null);
    assert.equal(ssoExpectedRoleFrom('none'), null);
});

test('ssoRoleFromArn: AWSReservedSSO_<ロール>_<hex> からロールの名前を取る', () => {
    assert.equal(ssoRoleFromArn(ARN_OK), 'SmalrubyBotKeyReader');
    assert.equal(ssoRoleFromArn(ARN_ADMIN), 'AdministratorAccess');
    assert.equal(ssoRoleFromArn('arn:aws:sts::1:assumed-role/AWSReservedSSO_My_Role_Name_0a1b2c3d4e5f6a7b/x'), 'My_Role_Name');
    assert.equal(ssoRoleFromArn('arn:aws:iam::1:user/someone'), null);
    assert.equal(ssoRoleFromArn(null), null);
});

test('ssoIdentityVerdict: 期待するロールだけなら ok', () => {
    const v = ssoIdentityVerdict({ expectedRole: 'SmalrubyBotKeyReader', arn: ARN_OK, roles: ['SmalrubyBotKeyReader'] });
    assert.equal(v.status, 'ok');
});

test('ssoIdentityVerdict: ちがうロールでログインしていたら wrong', () => {
    const v = ssoIdentityVerdict({ expectedRole: 'SmalrubyBotKeyReader', arn: ARN_ADMIN, roles: null });
    assert.equal(v.status, 'wrong');
    assert.equal(v.reason, 'role');
    assert.equal(v.role, 'AdministratorAccess');
});

test('ssoIdentityVerdict: 期待するロール以外も取れるなら wrong（切りかえれば管理者を取れる）', () => {
    const v = ssoIdentityVerdict({
        expectedRole: 'SmalrubyBotKeyReader', arn: ARN_OK, roles: ['SmalrubyBotKeyReader', 'AdministratorAccess'],
    });
    assert.equal(v.status, 'wrong');
    assert.equal(v.reason, 'extra-roles');
    assert.deepEqual(v.extraRoles, ['AdministratorAccess']);
});

test('ssoIdentityVerdict: 期待するロールが無いユーザー（ForbiddenException）は wrong', () => {
    const v = ssoIdentityVerdict({
        expectedRole: 'SmalrubyBotKeyReader', arn: null,
        identityError: 'An error occurred (ForbiddenException) when calling the GetRoleCredentials operation: No access',
        roles: ['AdministratorAccess'],
    });
    assert.equal(v.status, 'wrong');
    assert.equal(v.reason, 'extra-roles');
    const v2 = ssoIdentityVerdict({ expectedRole: 'SmalrubyBotKeyReader', identityError: 'ForbiddenException: No access' });
    assert.equal(v2.status, 'wrong');
    assert.equal(v2.reason, 'forbidden');
});

test('ssoIdentityVerdict: 判断できないとき（失効・ネットワーク）は unknown でログアウトしない', () => {
    assert.equal(ssoIdentityVerdict({ expectedRole: 'R', identityError: 'Error loading SSO Token: Token for smalruby does not exist' }).status, 'unknown');
    assert.equal(ssoIdentityVerdict({ expectedRole: 'R', identityError: 'Could not connect to the endpoint URL' }).status, 'unknown');
    // ロールの一覧が取れないときは、ARN が正しくても ok として覚えない（管理者が両方のロールを持つと見逃すため）
    const v = ssoIdentityVerdict({ expectedRole: 'SmalrubyBotKeyReader', arn: ARN_OK, roles: null });
    assert.equal(v.status, 'unknown');
    assert.equal(v.reason, 'roles-unknown');
    // 一覧が取れて、期待するロールだけなら ok
    assert.equal(ssoIdentityVerdict({ expectedRole: 'SmalrubyBotKeyReader', arn: ARN_OK, roles: ['SmalrubyBotKeyReader'] }).status, 'ok');
});

test('ssoIdentityVerdict: 期待するロールが設定で無効なら確かめない（ok）', () => {
    assert.equal(ssoIdentityVerdict({ expectedRole: null, arn: ARN_ADMIN }).status, 'ok');
});

test('ssoCheckAction: SSO のトークンが変わったときだけ確かめ直す', () => {
    // トークンが無く、前に何も無ければ確かめない
    assert.equal(ssoCheckAction(null, null), 'skip');
    assert.equal(ssoCheckAction({ key: 'a', status: 'ok' }, null), 'skip');
    // ログアウトしたあと（トークン無し）も、ちがうユーザーの判定を持ち続ける
    assert.equal(ssoCheckAction({ key: null, status: 'wrong' }, null), 'reuse');
    // 同じトークンなら使い回す
    assert.equal(ssoCheckAction({ key: 'a', status: 'ok' }, 'a'), 'reuse');
    assert.equal(ssoCheckAction({ key: 'a', status: 'wrong' }, 'a'), 'reuse');
    // 判断できなかったものと、新しいトークンは確かめる
    assert.equal(ssoCheckAction({ key: 'a', status: 'unknown' }, 'a'), 'verify');
    assert.equal(ssoCheckAction({ key: 'a', status: 'ok' }, 'b'), 'verify');
    assert.equal(ssoCheckAction({ key: null, status: 'wrong' }, 'b'), 'verify');
    assert.equal(ssoCheckAction(null, 'a'), 'verify');
});

test('ssoWrongUserMessage: 何が起きたかと、承認し直すユーザーを示す', () => {
    const m = ssoWrongUserMessage({ status: 'wrong', reason: 'role', role: 'AdministratorAccess' });
    assert.match(m, /管理者のユーザーで承認されました/);
    assert.match(m, /AdministratorAccess/);
    assert.match(m, /ログアウトしました/);
    assert.match(m, /プライベートウィンドウ/);
    assert.match(m, /smalruby-devcontainer/);
    assert.match(ssoWrongUserMessage({ status: 'wrong', reason: 'extra-roles', extraRoles: ['A', 'B'] }), /A, B/);
});

test('authNoticeKind: ちがうユーザーで承認されたら sso-wrong-user（起動待ちでも）', () => {
    assert.equal(authNoticeKind({ authError: 'x', ssoWrongUser: { role: 'A' } }), 'sso-wrong-user');
    assert.equal(authNoticeKind({ booting: true, authError: 'x', bootSsoDone: true, ssoWrongUser: { role: 'A' } }), 'sso-wrong-user');
    assert.equal(authNoticeKind({ booting: true, authError: 'x' }), 'boot-sso');
});

// === I/O（sso-identity.js）: aws の呼び出しは deps で差し替える ===

/**
 * aws の呼び出しを記録する偽物を作る。
 * @param {object} answers `<サブコマンド>` → 返す値（文字列）か Error
 * @returns {{execFile: Function, calls: string[][]}}
 */
function fakeAws(answers) {
    const calls = [];
    const execFile = async (cmd, args) => {
        calls.push(args);
        const key = args.slice(0, 2).join(' ');
        const a = answers[key];
        if (a instanceof Error) throw a;
        return { stdout: a == null ? '' : a, stderr: '' };
    };
    return { execFile, calls };
}

const cacheOf = (token) => ({ accessToken: token, region: 'ap-northeast-1', expiresAt: '2026-12-04T00:00:00Z' });

test('verifySsoIdentity: 管理者で承認されたら aws sso logout して state に残す', async () => {
    const { verifySsoIdentity } = require('../src/sso-identity');
    const aws = fakeAws({
        'sts get-caller-identity': JSON.stringify({ Arn: ARN_ADMIN, Account: '007325983811' }),
        'configure get': '007325983811\n',
        'sso list-account-roles': JSON.stringify({ roleList: [{ roleName: 'AdministratorAccess' }] }),
    });
    const logs = [];
    const state = {};
    const cfg = { ssoExpectedRole: 'SmalrubyBotKeyReader' };
    const v = await verifySsoIdentity(cfg, state, (l) => logs.push(l), { execFile: aws.execFile, readCache: () => cacheOf('tok-admin') });
    assert.equal(v.status, 'wrong');
    assert.ok(aws.calls.some((a) => a[0] === 'sso' && a[1] === 'logout'));
    assert.deepEqual(state.ssoWrongUser, { reason: 'role', role: 'AdministratorAccess', extraRoles: ['AdministratorAccess'] });
    // ログアウトしたあと（トークン無し）も判定を持ち続け、aws を呼ばない
    aws.calls.length = 0;
    const v2 = await verifySsoIdentity(cfg, state, () => {}, { execFile: aws.execFile, readCache: () => null });
    assert.equal(v2.status, 'wrong');
    assert.equal(aws.calls.length, 0);
    // アクセストークンをログに出さない
    assert.ok(logs.every((l) => !l.includes('tok-admin')));
});

test('verifySsoIdentity: 正しいユーザーなら ok、同じトークンでは aws を呼び直さない', async () => {
    const { verifySsoIdentity } = require('../src/sso-identity');
    const aws = fakeAws({
        'sts get-caller-identity': JSON.stringify({ Arn: ARN_OK }),
        'configure get': '007325983811',
        'sso list-account-roles': JSON.stringify({ roleList: [{ roleName: 'SmalrubyBotKeyReader' }] }),
    });
    const state = { ssoWrongUser: { role: 'old' } };
    const cfg = { ssoExpectedRole: 'SmalrubyBotKeyReader' };
    const deps = { execFile: aws.execFile, readCache: () => cacheOf('tok-ok') };
    assert.equal((await verifySsoIdentity(cfg, state, () => {}, deps)).status, 'ok');
    assert.equal(state.ssoWrongUser, null);
    assert.ok(!aws.calls.some((a) => a[1] === 'logout'));
    // list-account-roles にはアクセストークンと sso の region を渡す
    const list = aws.calls.find((a) => a[1] === 'list-account-roles');
    assert.ok(list.includes('tok-ok'));
    assert.ok(list.includes('ap-northeast-1'));
    const n = aws.calls.length;
    await verifySsoIdentity(cfg, state, () => {}, deps);
    assert.equal(aws.calls.length, n);
});

test('verifySsoIdentity: 期待するロールが設定に無ければ何もしない', async () => {
    const { verifySsoIdentity } = require('../src/sso-identity');
    const aws = fakeAws({});
    assert.equal(await verifySsoIdentity({}, {}, () => {}, { execFile: aws.execFile, readCache: () => cacheOf('t') }), null);
    assert.equal(aws.calls.length, 0);
});

test('verifySsoIdentity: get-caller-identity が失効で失敗したら unknown（ログアウトしない）', async () => {
    const { verifySsoIdentity } = require('../src/sso-identity');
    const err = Object.assign(new Error('Command failed'), { stderr: 'Error loading SSO Token: Token for smalruby does not exist' });
    const aws = fakeAws({
        'sts get-caller-identity': err,
        'configure get': '007325983811',
        'sso list-account-roles': new Error('UnauthorizedException: Session token not found or invalid'),
    });
    const state = {};
    const v = await verifySsoIdentity({ ssoExpectedRole: 'R' }, state, () => {}, { execFile: aws.execFile, readCache: () => cacheOf('t') });
    assert.equal(v.status, 'unknown');
    assert.ok(!aws.calls.some((a) => a[1] === 'logout'));
    assert.equal(state.ssoWrongUser, null);
});

test('checkAuthHealth: ちがうユーザーなら bot トークンが取れても auth の pause にする', async () => {
    const { checkAuthHealth } = require('../src/daemon');
    const state = { paused: false, pausedBy: null, authError: null, running: new Map() };
    const wrong = { status: 'wrong', reason: 'role', role: 'AdministratorAccess', extraRoles: [] };
    let calledToken = false;
    const ok = await checkAuthHealth({}, state, () => {}, {
        verifySso: async (c, s) => { s.ssoWrongUser = { reason: 'role', role: 'AdministratorAccess', extraRoles: [] }; return wrong; },
        botToken: async () => { calledToken = true; return 't'; },
    });
    assert.equal(ok, false);
    assert.equal(calledToken, false);
    assert.equal(state.pausedBy, 'auth');
    assert.match(state.authError, /管理者のユーザーで承認されました/);
    // 正しいユーザーで承認し直したら再開する
    const ok2 = await checkAuthHealth({}, state, () => {}, {
        verifySso: async (c, s) => { s.ssoWrongUser = null; return { status: 'ok' }; },
        botToken: async () => 't',
    });
    assert.equal(ok2, true);
    assert.equal(state.pausedBy, null);
    assert.equal(state.authError, null);
});

test('bootProjectInfo: 起動待ちでもちがうユーザーなら Project 情報を取らずに待つ', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const cfg = { owner: 'o', project: 4 };
    const state = { paused: false, pausedBy: null, authError: null };
    let n = 0;
    let resolved = 0;
    await bootProjectInfo(cfg, state, () => {}, {
        verifySso: async () => (++n < 2 ? { status: 'wrong', reason: 'role', role: 'AdministratorAccess', extraRoles: [] } : { status: 'ok' }),
        resolveProjectInfo: async () => { resolved += 1; return { projectId: 'P', fields: { Status: { options: {} } } }; },
        sleep: async () => {},
    });
    assert.equal(resolved, 1);
    assert.equal(cfg.projectId, 'P');
    assert.equal(state.booting, false);
    assert.equal(state.authError, null);
});

test('verifySsoIdentity: ロールの一覧を取れないときは ok と覚えず、次も確かめ直す', async () => {
    const { verifySsoIdentity } = require('../src/sso-identity');
    const aws = fakeAws({
        'sts get-caller-identity': JSON.stringify({ Arn: ARN_OK }),
        'configure get': '007325983811',
        'sso list-account-roles': new Error('Could not connect to the endpoint URL'),
    });
    const logs = [];
    const state = {};
    const cfg = { ssoExpectedRole: 'SmalrubyBotKeyReader' };
    const deps = { execFile: aws.execFile, readCache: () => cacheOf('tok-x') };
    assert.equal((await verifySsoIdentity(cfg, state, (l) => logs.push(l), deps)).status, 'unknown');
    assert.ok(!aws.calls.some((a) => a[1] === 'logout'));
    const n = aws.calls.length;
    await verifySsoIdentity(cfg, state, (l) => logs.push(l), deps);
    assert.ok(aws.calls.length > n);
    // 判断できないあいだのログは 1 回だけ
    assert.equal(logs.filter((l) => l.includes('確かめられない')).length, 1);
});

test('bootProjectInfo: --once でちがうユーザーなら待たずに終える', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const state = { paused: false, pausedBy: null, authError: null };
    await assert.rejects(bootProjectInfo({}, state, () => {}, {
        once: true,
        verifySso: async () => ({ status: 'wrong', reason: 'role', role: 'AdministratorAccess', extraRoles: [] }),
        resolveProjectInfo: async () => { throw new Error('should not be called'); },
        sleep: async () => { throw new Error('should not wait'); },
    }), /管理者のユーザーで承認されました/);
    assert.equal(state.booting, false);
});
