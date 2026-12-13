'use strict';
/**
 * 目印を信じる Bot の login・id を、固定の値でなく Bot の設定から決める（#2911）。
 * 純粋関数と 1 か所の設定（setAutopilotBot）だけを見る。実の bin/bot-token は呼ばない。
 */
const test = require('node:test');
const assert = require('node:assert');
const {
    AUTOPILOT_BOT_LOGIN, AUTOPILOT_BOT_ID,
    normalizeBotLogin, botIdentityFromEnv, parseBotEmailOutput, botIdentityMismatchLine, chooseAutopilotBot,
    setAutopilotBot, getAutopilotBot, autopilotBotEnv,
    isAutopilotBot, isTrustedAuthor, isAutopilotMarkerComment,
} = require('../src/phases');
const { resolveAutopilotBotIdentity } = require('../src/daemon');

const OTHER = { login: 'other-app[bot]', id: 4242 };

/** 設定を変えるテストのあとに既定へ戻す */
function withBot(identity, fn) {
    const prev = getAutopilotBot();
    try {
        setAutopilotBot(identity);
        return fn();
    } finally {
        setAutopilotBot(prev);
    }
}

test('normalizeBotLogin: slug と <slug>[bot] を <slug>[bot] にそろえ、おかしな形は null', () => {
    assert.equal(normalizeBotLogin('other-app'), 'other-app[bot]');
    assert.equal(normalizeBotLogin('other-app[bot]'), 'other-app[bot]');
    assert.equal(normalizeBotLogin(' other-app[bot] '), 'other-app[bot]');
    for (const bad of ['', null, undefined, 'a b', 'x/y', '-x', '[bot]', 'x[bot][bot]']) assert.equal(normalizeBotLogin(bad), null, String(bad));
});

test('botIdentityFromEnv: 何も無ければ既定（smalruby3-editor-bot と その id）', () => {
    assert.deepStrictEqual(botIdentityFromEnv({}), { login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID });
    assert.deepStrictEqual(botIdentityFromEnv(undefined), { login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID });
});

test('botIdentityFromEnv: AUTOPILOT_BOT_LOGIN / AUTOPILOT_BOT_ID を読む', () => {
    assert.deepStrictEqual(botIdentityFromEnv({ AUTOPILOT_BOT_LOGIN: 'other-app', AUTOPILOT_BOT_ID: '4242' }), OTHER);
    // 別の Bot で id が無ければ、既定の id を使わない（id の比べを外す）
    assert.deepStrictEqual(botIdentityFromEnv({ AUTOPILOT_BOT_LOGIN: 'other-app[bot]' }), { login: 'other-app[bot]', id: null });
    // 既定の Bot で id が無ければ、既定の id
    assert.deepStrictEqual(botIdentityFromEnv({ AUTOPILOT_BOT_LOGIN: 'smalruby3-editor-bot' }), { login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID });
    // おかしな値は捨てて既定
    assert.deepStrictEqual(botIdentityFromEnv({ AUTOPILOT_BOT_LOGIN: 'a b', AUTOPILOT_BOT_ID: '1' }), { login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID });
    assert.deepStrictEqual(botIdentityFromEnv({ AUTOPILOT_BOT_LOGIN: 'other-app', AUTOPILOT_BOT_ID: 'x1' }), { login: 'other-app[bot]', id: null });
});

test('parseBotEmailOutput: bin/bot-token --bot-email の出力から login と id を取る', () => {
    assert.deepStrictEqual(parseBotEmailOutput('other-app[bot]\t4242+other-app[bot]@users.noreply.github.com\n'), OTHER);
    // id が email に無い形は id null
    assert.deepStrictEqual(parseBotEmailOutput('other-app[bot]\tother-app[bot]@users.noreply.github.com'), { login: 'other-app[bot]', id: null });
    // email の slug が名前と違うなら id は信じない
    assert.deepStrictEqual(parseBotEmailOutput('other-app[bot]\t1+evil[bot]@users.noreply.github.com'), { login: 'other-app[bot]', id: null });
    for (const bad of ['', null, '   ', 'a b c']) assert.equal(parseBotEmailOutput(bad), null, String(bad));
});

test('botIdentityMismatchLine: 食い違ったときだけ 1 行', () => {
    assert.equal(botIdentityMismatchLine({ login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID }, { login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID }), null);
    assert.equal(botIdentityMismatchLine({ login: 'Other-App[bot]', id: 4242 }, OTHER), null, '大文字小文字は区別しない');
    assert.equal(botIdentityMismatchLine({ login: 'other-app[bot]', id: null }, OTHER), null, '設定に id が無いだけなら食い違いではない');
    const line = botIdentityMismatchLine({ login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID }, OTHER);
    assert.match(line, /smalruby3-editor-bot\[bot\]/);
    assert.match(line, /other-app\[bot\]/);
    assert.ok(!line.includes('\n'));
    assert.match(botIdentityMismatchLine({ login: 'other-app[bot]', id: 1 }, OTHER), /4242/);
});

test('isAutopilotBot / isTrustedAuthor / isAutopilotMarkerComment: 設定した Bot を信じ、既定の Bot は信じない', () => {
    withBot(OTHER, () => {
        assert.equal(isAutopilotBot({ login: 'other-app[bot]', type: 'Bot', id: 4242 }), true);
        assert.equal(isAutopilotBot({ login: 'other-app', __typename: 'Bot', databaseId: 4242 }), true);
        assert.equal(isAutopilotBot({ login: 'other-app[bot]', type: 'Bot', id: 1 }), false, 'id が違えば信じない');
        assert.equal(isAutopilotBot({ login: 'other-app', type: 'User', id: 4242 }), false, '同じ名前の User は信じない');
        assert.equal(isAutopilotBot({ login: AUTOPILOT_BOT_LOGIN, type: 'Bot', id: AUTOPILOT_BOT_ID }), false);
        assert.equal(isTrustedAuthor({ login: 'other-app[bot]', type: 'Bot', id: 4242 }), true);
        assert.equal(isAutopilotMarkerComment({ user: { login: 'other-app[bot]', type: 'Bot', id: 4242 } }), true);
    });
    // 戻したら既定の Bot
    assert.equal(isAutopilotBot({ login: AUTOPILOT_BOT_LOGIN, type: 'Bot', id: AUTOPILOT_BOT_ID }), true);
});

test('isAutopilotBot: 設定の id が null なら id を比べない', () => {
    withBot({ login: 'other-app[bot]', id: null }, () => {
        assert.equal(isAutopilotBot({ login: 'other-app[bot]', type: 'Bot', id: 99 }), true);
    });
});

test('setAutopilotBot: おかしな値は受けず、既定のまま', () => {
    const prev = getAutopilotBot();
    assert.throws(() => setAutopilotBot({ login: 'a b', id: 1 }));
    assert.deepStrictEqual(getAutopilotBot(), prev);
});

test('autopilotBotEnv: worker に渡す env の形', () => {
    assert.deepStrictEqual(autopilotBotEnv(OTHER), { AUTOPILOT_BOT_LOGIN: 'other-app[bot]', AUTOPILOT_BOT_ID: '4242' });
    assert.deepStrictEqual(autopilotBotEnv({ login: 'other-app[bot]', id: null }), { AUTOPILOT_BOT_LOGIN: 'other-app[bot]', AUTOPILOT_BOT_ID: '' });
    // 渡した env を読み直すと同じ Bot になる（worker の author-permissions・node -e）
    assert.deepStrictEqual(botIdentityFromEnv(autopilotBotEnv(OTHER)), OTHER);
    assert.deepStrictEqual(autopilotBotEnv(), autopilotBotEnv(getAutopilotBot()));
});

test('resolveAutopilotBotIdentity: Bot の設定の値を使い、食い違えばログに 1 行', async () => {
    const prev = getAutopilotBot();
    try {
        const logs = [];
        const got = await resolveAutopilotBotIdentity((m) => logs.push(m), { botIdentity: async () => OTHER });
        assert.deepStrictEqual(got, OTHER);
        assert.deepStrictEqual(getAutopilotBot(), OTHER);
        assert.equal(logs.length, 1);
        assert.match(logs[0], /other-app\[bot\]/);

        // 同じなら何も出さない
        const logs2 = [];
        await resolveAutopilotBotIdentity((m) => logs2.push(m), { botIdentity: async () => OTHER });
        assert.deepStrictEqual(logs2, []);
    } finally {
        setAutopilotBot(prev);
    }
});

test('resolveAutopilotBotIdentity: Bot の設定が読めなければ、いまの値のまま（ログに 1 行）', async () => {
    const prev = getAutopilotBot();
    try {
        const logs = [];
        const got = await resolveAutopilotBotIdentity((m) => logs.push(m), { botIdentity: async () => { throw new Error('no key'); } });
        assert.deepStrictEqual(got, prev);
        assert.deepStrictEqual(getAutopilotBot(), prev);
        assert.equal(logs.length, 1);
        const logs2 = [];
        await resolveAutopilotBotIdentity((m) => logs2.push(m), { botIdentity: async () => null });
        assert.deepStrictEqual(getAutopilotBot(), prev);
        assert.equal(logs2.length, 1);
    } finally {
        setAutopilotBot(prev);
    }
});

test('chooseAutopilotBot: login が同じで Bot の設定に id が無ければ、いまの id を残す', () => {
    assert.deepStrictEqual(chooseAutopilotBot({ login: 'Other-App[bot]', id: 4242 }, { login: 'other-app[bot]', id: null }),
        { login: 'other-app[bot]', id: 4242 });
    assert.deepStrictEqual(chooseAutopilotBot({ login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID }, OTHER), OTHER);
    assert.deepStrictEqual(chooseAutopilotBot({ login: AUTOPILOT_BOT_LOGIN, id: AUTOPILOT_BOT_ID }, { login: 'other-app[bot]', id: null }),
        { login: 'other-app[bot]', id: null }, '別の Bot なら既定の id を持ちこまない');
});

test('resolveAutopilotBotIdentity: 同じ Bot で設定に id が無くても、id での比べを外さない', async () => {
    const prev = getAutopilotBot();
    try {
        setAutopilotBot(OTHER);
        const logs = [];
        const got = await resolveAutopilotBotIdentity((m) => logs.push(m), { botIdentity: async () => ({ login: 'other-app[bot]', id: null }) });
        assert.deepStrictEqual(got, OTHER);
        assert.deepStrictEqual(logs, []);
    } finally {
        setAutopilotBot(prev);
    }
});
