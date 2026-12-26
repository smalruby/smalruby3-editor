// The practice game's journal follows the language setting (#4209):
// kanji and kana for ja, hiragana only for ja-Hira, English by default.
const test = require('tap').test;
const FormatMessage = require('format-message');
const KoshienBlocks = require('../../src/extensions/koshien/index.js');

// A runtime whose formatMessage is a real format-message instance set to
// the given locale, like the one the GUI hands to the extension.
const createRuntime = (locale, mockConfig = {}) => {
    const formatMessage = FormatMessage.namespace();
    formatMessage.setup({ locale, translations: { [locale]: {} }, missingTranslation: 'ignore' });
    const runtime = {
        on: () => {},
        emit: () => {},
        getEditingTarget: () => ({ getAllVariableNamesInScopeByType: () => [] }),
        getKoshienMockConfig: () => mockConfig,
        formatMessage,
    };
    return runtime;
};

const createBlocks = (locale, mockConfig) => {
    const blocks = new KoshienBlocks(createRuntime(locale, mockConfig || { rival: 'stop' }));
    // getInfo merges the extension's translations into the current locale.
    blocks.getInfo();
    return blocks;
};

const texts = (blocks) => blocks.runtime.koshienMockState.journal.map((e) => e.text);

// Run every kind of journal line this extension writes itself (not the
// error messages that come from the mock game), in one game.
const playEveryLine = (blocks) => {
    blocks.connectGame({ NAME: 'p1' });
    const client = blocks._mockClient;
    client.getMapArea('3:2');
    client.setMessage('hello');
    client.getMapArea('3:2');
    client.getMapArea('3:2'); // over the limit of two actions
    client.turnOver();
    client.moveTo('4:2');
    client.moveTo('4:2'); // twice in a turn
    client.turnOver();
    client.setItem('dynamite', '5:2');
    client.setItem('bomb', '3:2');
    client.turnOver();
    // Run out of turns, then a command after the end.
    while (!client._finished) {
        client.turnOver();
    }
    client.turnOver();
    const first = texts(blocks);
    // The user's goal, then the turns of the rival; positions without a value.
    client.connect('p1');
    client.getMapArea(null);
    client.moveTo('');
    client.turnOver();
    client.getMapArea('', { nilItem: true });
    [client._session._pawn(1).x, client._session._pawn(1).y] = client._session.goal;
    client.turnOver();
    const second = texts(blocks);
    // Before connecting, in another runtime (connecting clears the journal).
    const before = new KoshienBlocks({ ...blocks.runtime });
    before.getInfo();
    before._mockClient.getMapArea('3:2');
    return first.concat(
        second,
        before._mockClient._journal.map((e) => e.text),
    );
};

const KANJI = /[一-鿿]/;

test('ja: the journal is written in kanji and kana', (t) => {
    const lines = playEveryLine(createBlocks('ja'));
    const all = lines.join('\n');
    t.match(all, /ゲーム開始: マップ「/);
    t.match(all, /マップ取得 \(3:2\)/);
    t.match(all, /移動を予約 \(4:2\)/);
    t.match(all, /ダイナマイト設置を予約 \(5:2\)/);
    t.match(all, /爆弾設置を予約 \(3:2\)/);
    t.match(all, /メッセージ「hello」/);
    t.match(all, /ターン終了 → ターン2 \(自分: /);
    t.match(all, /行動できません（行動は1ターンに2回まで。「ターンを終了する」を実行してください）/);
    t.match(all, /移動は1ターンに一度しかできません/);
    t.match(all, /先に「プレイヤー名を◯◯にして、ゲームサーバへ接続する」を実行してください/);
    t.match(all, /50ターンを過ぎました（タイムアップ、スコア /);
    t.match(all, /ゲームは終わりました/);
    t.match(all, /マップ取得 \(まだ見ていない座標（nil）\)/);
    t.match(all, /移動 \(空の座標\)/);
    t.match(all, /マップ取得 \(リストの範囲の外の項目（Ruby では nil）\)/);
    t.match(all, /相手のターン → ターン4 \(相手: /);
    t.match(all, /相手は50ターンを過ぎました（タイムアップ、スコア /);
    t.match(all, /ゲーム終了: 最終スコア 自分 -?\d+ \/ 相手 -?\d+/);
    for (const word of ['よやく', 'さいしゅう', 'じぶん', 'さきに', 'ばくだん', 'すぎました']) {
        t.notOk(all.includes(word), `no hiragana-only word "${word}"`);
    }
    t.end();
});

test('ja-Hira: the journal is written in hiragana only', (t) => {
    const lines = playEveryLine(createBlocks('ja-Hira'));
    // The map name comes from the map data: leave it out of the check.
    // So do the error messages, which come from the mock game.
    const all = lines
        .map((line) => line.replace(/(\)): (移動できない座標です|指定された座標はマップ上に存在しません)$/, '$1'))
        .join('\n')
        .replace(/マップ「[^」]*」/g, 'マップ「」');
    t.match(all, /マップしゅとく \(まだみていないざひょう（nil）\)/);
    t.match(all, /あいてのターン → ターン4 \(あいて: /);
    t.match(all, /ゲームしゅうりょう: さいしゅうスコア じぶん /);
    t.match(all, /ゲームかいし: マップ「/);
    t.match(all, /マップしゅとく \(3:2\)/);
    t.match(all, /いどうをよやく \(4:2\)/);
    t.match(all, /ばくだんせっちをよやく \(3:2\)/);
    t.match(all, /ターンしゅうりょう → ターン2 \(じぶん: /);
    t.match(all, /50ターンをすぎました（タイムアップ、スコア /);
    t.notOk(
        KANJI.test(all),
        `no kanji in:\n${all
            .split('\n')
            .filter((l) => KANJI.test(l))
            .join('\n')}`,
    );
    t.end();
});

test('ja and ja-Hira: the goal and the error stop', (t) => {
    for (const [locale, goal, halt] of [
        ['ja', /ゴールしました！ 最終スコア \d+/, /エラーでAIを止めました（本番のゲームでも、ここで止まります）/],
        [
            'ja-Hira',
            /ゴールしました！ さいしゅうスコア \d+/,
            /エラーでAIをとめました（ほんばんのゲームでも、ここでとまります）/,
        ],
    ]) {
        const blocks = createBlocks(locale);
        blocks.connectGame({ NAME: 'p1' });
        const client = blocks._mockClient;
        // Put the player next to the goal (8:9) and step onto it.
        const pawn = client._session._pawn(1);
        pawn.x = 8;
        pawn.y = 8;
        client.moveTo('8:9');
        client.turnOver();
        t.match(texts(blocks).join('\n'), goal, `${locale}: goal`);
        client.haltWithError('x');
        t.match(texts(blocks).join('\n'), halt, `${locale}: halt`);

        const stopped = createBlocks(locale);
        stopped.connectGame({ NAME: 'p1' });
        stopped._mockClient.stopByUser();
        const last = texts(stopped).pop();
        // The stop button and the "stop all" block share this line: it must
        // not say that the button was pressed (#4079).
        t.match(
            last,
            locale === 'ja' ? /^止めたので、AIを止めました/ : /^とめたので、AIをとめました/,
            `${locale}: stop`,
        );
        t.match(
            last,
            locale === 'ja'
                ? /もう一度「ゲームサーバへ接続する」か緑の旗を押すと/
                : /もういちど「ゲームサーバへせつぞくする」かみどりのはたをおすと/,
            `${locale}: how to start over`,
        );
        stopped.turnOver({});
        t.equal(
            texts(stopped).pop(),
            locale === 'ja'
                ? '命令は受け付けていません。もう一度「ゲームサーバへ接続する」か緑の旗からやり直してください'
                : 'めいれいはうけつけていません。もういちど「ゲームサーバへせつぞくする」かみどりのはたからやりなおしてください',
            `${locale}: commands after the stop`,
        );
    }
    t.end();
});

test('default: the journal is in English', (t) => {
    const all = playEveryLine(createBlocks('en')).join('\n');
    t.match(all, /Game start: map "/);
    t.match(all, /Move reserved \(4:2\)/);
    t.match(all, /End of turn → turn 2 \(you: /);
    t.notOk(
        /[぀-ヿ]/.test(all.replace(/map "[^"]*"|\): .*です$|\): .*ません$/gm, '')),
        'no Japanese besides the map name and the messages of the mock game',
    );
    t.end();
});

// The same names as the practice settings show (gui.koshienSettingsModal.rival* of scratch-gui); the test
// test/unit/components/koshien-names.test.jsx of scratch-gui compares the two (#4735).
test('the first line names the rival AI in the words of the practice settings', (t) => {
    const names = {
        ja: { goal: 'ゴール優先', item: 'アイテム優先', stop: '停止', random: 'ランダム' },
        'ja-Hira': { goal: 'ゴールゆうせん', item: 'アイテムゆうせん', stop: 'ていし', random: 'ランダム' },
        en: {
            goal: 'Heads for the goal',
            item: 'Hunts for items',
            stop: 'Stands still',
            random: 'Moves randomly',
        },
    };
    const headings = { ja: '相手のAI', 'ja-Hira': 'あいてのAI', en: 'rival AI' };
    for (const [locale, labels] of Object.entries(names)) {
        for (const [rival, label] of Object.entries(labels)) {
            const blocks = createBlocks(locale, { rival });
            blocks.connectGame({ NAME: 'p1' });
            const first = texts(blocks)[0];
            t.ok(first.endsWith(` / ${headings[locale]}: ${label}`), `${locale} ${rival}: ${first}`);
            t.equal(blocks.runtime.koshienMockState.strategy, rival, 'the inner value stays');
        }
    }
    t.end();
});
