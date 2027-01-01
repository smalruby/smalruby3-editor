/**
 * コース「チャットをつくろう」の課題の文の言葉と条件（taskParts・#5862）を、生徒の作品の見立て
 * （test/helpers/lesson-task-parts-world.js）で確かめる: まちがえた所に印が付き、作り方がちがっても正しければ「できた！」。
 * 本物の VM で動かすテストは challenge-goals-chat-parts.test.js。
 */
import { COURSES, courseLessons } from '../../../../src/lib/lessons/courses';
import { CLICKED, FLAG, KEY, RECEIVED, World, onKey, onMessage } from '../../../helpers/lesson-task-parts-world';

const DONE = null;
const SM = 'シマラビのメッセージ';
const NM = 'シマネコのメッセージ';
const ASK = 'メッセージを入力';
const two = { spriteCount: 2 };
const neko = { target: 'neko' };
const LIST = 'data_listcontainsitem';
const IF_ELSE = 'control_if_else';
const FOREVER = 'control_forever';
const SENSOR = 'meshV2_getSensorValue';

// 1-2・4-2 の「ずっと」: 変数に入れて（送って）、変数と聞く。texts を順に答える
const chat = (
    w,
    texts,
    { set = (text) => text, ask = (text) => text, send = false, name = SM, loop = FOREVER } = {},
) => {
    const script = w.run(FLAG).ask(ASK, texts[0]);
    if (loop) script.does(loop);
    texts.forEach((text, i) => {
        script.set(name, set(text));
        if (send) script.send(name);
        script.ask(ask(text), texts[i + 1]);
    });
    return script;
};
const untilEnd = (w, last, { says = true, hat = FLAG } = {}) => {
    const script = w.run(hat).ask(ASK, 'あ').does('control_repeat_until', {}, 2);
    if (says) script.sayForSecs('あ');
    return script.ask(ASK, last);
};
const lot = (w, number, text, { name = 'くじ', hat = CLICKED } = {}) =>
    w.run(hat).does('operator_random', { FROM: 1, TO: 3 }).set(name, number).does(IF_ELSE).sayForSecs(text);
const hand = (w, answer, number, text, { name = '手' } = {}) =>
    w
        .run(CLICKED)
        .ask('0:グー 1:チョキ 2:パー', answer)
        .does('operator_random', { FROM: 0, TO: 2 })
        .set(name, number)
        .does(IF_ELSE)
        .sayForSecs(text);
const mood = (w, key, value) => w.run(KEY, onKey(key)).set('シマラビのきぶん', value);
const readMood = (w, text, remote) =>
    w.run(CLICKED, neko).does(SENSOR, { NAME: 'シマネコのきぶん' }).sayForSecs(text, remote);
const receive = (w, name, options = {}) => w.run(RECEIVED, { ...onMessage(name), ...neko, ...options });
const group = (w, { name = 'なまえ', join = 2, message = 'たろう：やあ' } = {}) =>
    w
        .run(FLAG)
        .ask('名前は？', 'たろう')
        .set(name, 'たろう')
        .ask(ASK, 'やあ')
        .does(FOREVER)
        .does('operator_join', {}, join)
        .set('メッセージ', message)
        .send('メッセージ');
const dmSend = (w) =>
    w
        .run(FLAG)
        .ask(ASK, 'やあ')
        .set('メッセージ', 'たろう：やあ')
        .ask('だれに送る？', 'ミミ')
        .set('あてさき', 'ミミ');
const dmReceive = (w) =>
    receive(w, 'メッセージ')
        .does('control_if')
        .does('operator_equals')
        .does(SENSOR, { NAME: 'あてさき' })
        .does('data_variable', { VARIABLE: 'なまえ' });
const NG = '送らずに「その言葉は送れません」と言おう';
const checksNg = (script) => script.does(LIST).does(IF_ELSE);
const warned = (w) => checksNg(w.run(FLAG).ask(ASK, 'ばか')).sayForSecs('その言葉は送れません').ask('');
const sends = (script, text) => script.set(SM, text).send(SM);
const password = (w, answer) => w.run(FLAG).ask('合言葉は？', answer).does('operator_equals').does(IF_ELSE);
const costume = (script, name) => script.does('looks_switchcostumeto', { COSTUME: name });

// [チャレンジ, 場面, 印の付く言葉（DONE =「できた！」）, 動かし方, 作品の状態]
const SCENES = [
    ['chat-l1-sequence', '答え', DONE, (w) => w.run(FLAG).ask(ASK, 'やあ').set(SM, 'やあ').sayForSecs('やあ')],
    [
        'chat-l1-sequence',
        '変数の名前がちがい、「言う」（秒なし）で作った',
        DONE,
        (w) => w.run(FLAG).ask(ASK, 'やあ').set('メモ', 'やあ').say('やあ'),
    ],
    [
        'chat-l1-sequence',
        '(答え) を入れ忘れ 0 のまま',
        '入力した文字を変数「シマラビのメッセージ」に入れて',
        (w) => w.run(FLAG).ask(ASK, 'やあ').set(SM, '0').sayForSecs('0'),
    ],
    [
        'chat-l1-sequence',
        '言う前に止まっている',
        'その変数を 2 秒言う',
        (w) => w.run(FLAG).ask(ASK, 'やあ').set(SM, 'やあ'),
    ],
    [
        'chat-l1-sequence',
        '旗でなくシマラビを押したら',
        '緑の旗を押したら',
        (w) => w.run(CLICKED).ask(ASK, 'やあ').set(SM, 'やあ').sayForSecs('やあ'),
    ],

    ['chat-l1-repeat', '答え（2 回書く）', DONE, (w) => chat(w, ['あ', 'い'])],
    ['chat-l1-repeat', '変数の名前がちがう', DONE, (w) => chat(w, ['あ', 'い'], { name: 'メモ' })],
    ['chat-l1-repeat', '1 回だけ書いた', 'をくり返そう', (w) => chat(w, ['あ'])],
    [
        'chat-l1-repeat',
        '質問に変数を入れ忘れ',
        '(シマラビのメッセージ) と聞いて待つ',
        (w) => chat(w, ['あ', 'い'], { ask: () => ASK }),
    ],
    [
        'chat-l1-repeat',
        '(答え) を入れ忘れ 0 のまま',
        '変数「シマラビのメッセージ」を (答え) にして',
        (w) => chat(w, ['あ', 'い'], { set: () => '0', ask: () => '0' }),
    ],
    ['chat-l1-repeat', '「ずっと」を忘れ', 'をくり返そう', (w) => chat(w, ['あ'], { loop: null })],

    [
        'chat-l1-branch',
        '答え（書いてから、空でも試した）',
        DONE,
        (w) => {
            w.run(FLAG).ask(ASK, 'やあ').does(IF_ELSE).set(SM, 'やあ').sayForSecs('やあ');
            w.run(FLAG).ask(ASK, '').does(IF_ELSE).sayForSecs('何か書いてね');
        },
    ],
    [
        'chat-l1-branch',
        '変数の名前がちがい、「もし」を 2 つ使った',
        DONE,
        (w) => {
            w.run(FLAG).ask(ASK, '').does('control_if', {}, 2).say('何か書いてね');
            w.run(FLAG).ask(ASK, 'やあ').does('control_if', {}, 2).set('メモ', 'やあ').say('やあ');
        },
    ],
    [
        'chat-l1-branch',
        '何も入力しないほうを試し忘れ',
        '何も入力しなかったら「何か書いてね」と言い',
        (w) => w.run(FLAG).ask(ASK, 'やあ').does(IF_ELSE).set(SM, 'やあ').sayForSecs('やあ'),
    ],
    [
        'chat-l1-branch',
        '書くほうを試し忘れ',
        '書いたら変数「シマラビのメッセージ」に入れて',
        (w) => w.run(FLAG).ask(ASK, '').does(IF_ELSE).sayForSecs('何か書いてね'),
    ],
    [
        'chat-l1-branch',
        '「もし」と「でなければ」が逆',
        '何も入力しなかったら「何か書いてね」と言い',
        (w) => {
            w.run(FLAG).ask(ASK, 'やあ').does(IF_ELSE).sayForSecs('何か書いてね');
            w.run(FLAG).ask(ASK, '').does(IF_ELSE).set(SM, '').sayForSecs('');
        },
    ],

    ['chat-l1-read-diagram', '答え', DONE, (w) => untilEnd(w, 'おわり').say('またね')],
    [
        'chat-l1-read-diagram',
        '「またね」を「2 秒言う」で作った',
        DONE,
        (w) => untilEnd(w, 'おわり').sayForSecs('またね'),
    ],
    [
        'chat-l1-read-diagram',
        'シマラビを押して始めた（始め方は文に無い）',
        DONE,
        (w) => untilEnd(w, 'おわり', { hat: CLICKED }).say('またね'),
    ],
    ['chat-l1-read-diagram', '「おわり」を打っていない', '「おわり」と入力するまで', (w) => untilEnd(w, 'い')],
    [
        'chat-l1-read-diagram',
        '終わりの言葉を「またね」にした',
        '「おわり」と入力するまで',
        (w) => untilEnd(w, 'またね').say('またね'),
    ],
    ['chat-l1-read-diagram', '「またね」を忘れ', '最後に「またね」と言う', (w) => untilEnd(w, 'おわり')],
    [
        'chat-l1-read-diagram',
        'くり返しの中の「言う」を忘れ',
        '聞いて言うをくり返し',
        (w) => untilEnd(w, 'おわり', { says: false }).say('またね'),
    ],
    [
        'chat-l1-read-diagram',
        'はじめから「おわり」と打った',
        '聞いて言うをくり返し',
        (w) => w.run(FLAG).ask(ASK, 'おわり').does('control_repeat_until').say('またね'),
    ],
    [
        'chat-l1-read-diagram',
        'くり返しを使わず、「もし」で 1 回',
        '聞いて言うをくり返し',
        (w) => w.run(FLAG).ask(ASK, 'おわり').does('control_if').say('またね'),
    ],

    [
        'chat-l2-omikuji',
        '答え',
        DONE,
        (w) => {
            lot(w, 1, '大吉');
            lot(w, 2, '小吉');
        },
    ],
    [
        'chat-l2-omikuji',
        '変数の名前がちがう',
        DONE,
        (w) => {
            lot(w, 3, '小吉', { name: 'うらない' });
            lot(w, 1, '大吉', { name: 'うらない' });
        },
    ],
    ['chat-l2-omikuji', '小吉しか出ていない', 'くじが 1 なら「大吉」', (w) => lot(w, 2, '小吉')],
    ['chat-l2-omikuji', '大吉しか出ていない', 'それ以外は「小吉」', (w) => lot(w, 1, '大吉')],
    [
        'chat-l2-omikuji',
        '大吉と小吉が逆（変数は、ほかにもある）',
        'くじが 1 なら「大吉」',
        (w) => {
            w.setVariable('変数', 1);
            lot(w, 2, '大吉');
            lot(w, 1, '小吉');
        },
    ],
    [
        'chat-l2-omikuji',
        '乱数を変数に入れ忘れ',
        '1 から 3 の乱数を変数「くじ」に入れて',
        (w) => w.run(CLICKED).does('data_setvariableto', { VARIABLE: 'くじ', VALUE: 0 }).does(IF_ELSE).say('小吉'),
    ],
    ['chat-l2-omikuji', '旗で始めた', 'シマラビを押したら', (w) => lot(w, 1, '大吉', { hat: FLAG })],

    [
        'chat-l2-janken',
        '答え（変数の名前がちがってもよい）',
        DONE,
        (w) => {
            hand(w, '0', 0, 'あいこ', { name: 'あいて' });
            hand(w, '0', 1, '勝負あり', { name: 'あいて' });
        },
    ],
    ['chat-l2-janken', 'あいこしか出ていない', 'ちがえば「勝負あり」', (w) => hand(w, '0', 0, 'あいこ')],
    [
        'chat-l2-janken',
        '手と比べず、いつも「勝負あり」',
        '答えと手が同じなら「あいこ」',
        (w) => {
            hand(w, '0', 0, '勝負あり');
            hand(w, '0', 1, '勝負あり');
        },
    ],
    [
        'chat-l2-janken',
        '聞き忘れ',
        '「0:グー 1:チョキ 2:パー」と聞こう',
        (w) => w.run(CLICKED).does('operator_random', { FROM: 0, TO: 2 }).set('手', 1).does(IF_ELSE),
    ],

    [
        'chat-l3-local-message',
        '答え',
        DONE,
        (w) => {
            w.run(FLAG).ask(ASK, 'やあ').set(SM, 'やあ').send(SM);
            receive(w, SM).does('data_variable', { VARIABLE: SM }).sayForSecs('やあ');
        },
        two,
    ],
    [
        'chat-l3-local-message',
        '(答え) を入れ忘れ 0 のまま',
        '答えを変数「シマラビのメッセージ」に入れて',
        (w) => {
            w.run(FLAG).ask(ASK, 'やあ').set(SM, '0').send(SM);
            receive(w, SM).does('data_variable', { VARIABLE: SM }).sayForSecs('0');
        },
        two,
    ],

    [
        'chat-l3-mesh-signal',
        '答え（「言う」の秒は無くてもよい）',
        DONE,
        (w) => {
            w.extensions.add('meshV2');
            w.run(KEY, onKey('space')).send('てをふる');
            receive(w, 'てをふる').say('やあ！');
        },
        two,
    ],
    [
        'chat-l3-mesh-signal',
        '拡張機能を足し忘れ',
        '拡張機能「メッシュ」を足そう',
        (w) => {
            w.run(KEY, onKey('space')).send('てをふる');
            receive(w, 'てをふる').say('やあ！');
        },
        two,
    ],
    [
        'chat-l3-mesh-signal',
        '別のメッセージを送った',
        'メッセージ「てをふる」を送る',
        (w) => {
            w.extensions.add('meshV2');
            w.run(KEY, onKey('space')).send('メッセージ1');
        },
        two,
    ],
    [
        'chat-l3-mesh-signal',
        '受け取るほうの ▼ がちがう',
        '「てをふる」を受け取ったら',
        (w) => {
            w.extensions.add('meshV2');
            w.run(KEY, onKey('space')).send('てをふる');
        },
        two,
    ],

    [
        'chat-l3-mesh-variable',
        '答え',
        DONE,
        (w) => {
            mood(w, '1', 'うれしい');
            mood(w, '2', 'ねむい');
            readMood(w, 'ねむい', ['ねむい']);
        },
    ],
    [
        'chat-l3-mesh-variable',
        '2 のキーを試し忘れ',
        '2 のキーで「ねむい」',
        (w) => {
            mood(w, '1', 'うれしい');
            readMood(w, 'ねむい', ['ねむい']);
        },
    ],
    [
        'chat-l3-mesh-variable',
        '相手の気分がまだ届いていない',
        'シマネコの気分（「シマネコのきぶん」のセンサーの値）を 2 秒言う',
        (w) => {
            mood(w, '1', 'うれしい');
            mood(w, '2', 'ねむい');
            readMood(w, '');
        },
    ],

    ['chat-l4-send-repeat', '答え（2 回送る）', DONE, (w) => chat(w, ['あ', 'い'], { send: true })],
    [
        'chat-l4-send-repeat',
        '最初のプログラムのまま',
        '何回でも送れるようにしよう',
        (w) => w.run(FLAG).ask(ASK, 'あ').set(SM, 'あ').send(SM),
    ],
    ['chat-l4-send-repeat', '1 回だけ送った', '何回でも送れるようにしよう', (w) => chat(w, ['あ'], { send: true })],
    [
        'chat-l4-send-repeat',
        '「ずっと」の中の「聞いて待つ」を忘れ（送り続ける）',
        '「(シマラビのメッセージ) と聞いて待つ」を足す',
        (w) => {
            const script = w.run(FLAG).ask(ASK, 'あ').does(FOREVER);
            for (let i = 0; i < 50; i += 1) sends(script, 'あ');
        },
    ],
    [
        'chat-l4-send-repeat',
        '質問に変数を入れ忘れ',
        '「(シマラビのメッセージ) と聞いて待つ」を足す',
        (w) => chat(w, ['あ', 'い'], { send: true, ask: () => ASK }),
    ],
    [
        'chat-l4-send-repeat',
        '(答え) を入れ忘れ',
        '「シマラビのメッセージを (答え) にする」と「送る」を「ずっと」の中に入れ',
        (w) => chat(w, ['あ', 'い'], { send: true, set: () => '0', ask: () => '0' }),
    ],

    [
        'chat-l4-both-ways',
        '旗を押さず、相手の分だけ受け取って言えた（送ることは文に無い）',
        DONE,
        (w) => receive(w, NM).does(SENSOR, { NAME: NM }).say('やあ', ['やあ']),
    ],
    [
        'chat-l4-both-ways',
        '受け取る ▼ が自分のメッセージ',
        'メッセージ「シマネコのメッセージ」を受け取ったら',
        (w) => {
            chat(w, ['あ', 'い'], { send: true });
            receive(w, SM).does(SENSOR, { NAME: NM }).say('やあ', ['やあ']);
        },
    ],
    [
        'chat-l4-both-ways',
        '自分のメッセージのセンサーの値を言った',
        '「シマネコのメッセージ」のセンサーの値を言う',
        (w) => {
            chat(w, ['あ', 'い'], { send: true });
            receive(w, NM).does(SENSOR, { NAME: SM }).say('い', ['やあ']);
        },
    ],

    ['chat-l4-group', '答え', DONE, (w) => group(w)],
    ['chat-l4-group', '名前の変数の名前がちがう', DONE, (w) => group(w, { name: 'ニックネーム' })],
    [
        'chat-l4-group',
        '最初のプログラムのまま',
        '「名前は？」と聞いて変数「なまえ」に入れ',
        (w) => w.run(FLAG).ask(ASK, 'やあ').does(FOREVER).set('メッセージ', 'やあ').send('メッセージ'),
    ],
    [
        'chat-l4-group',
        '名前をつなぎ忘れ',
        '「なまえ：メッセージ」の形で送ろう',
        (w) => group(w, { join: 0, message: 'やあ' }),
    ],
    [
        'chat-l4-group',
        '「：」を入れ忘れ',
        '「なまえ：メッセージ」の形で送ろう',
        (w) => group(w, { join: 1, message: 'たろうやあ' }),
    ],

    [
        'chat-l4-dm',
        '答え',
        DONE,
        (w) => {
            dmSend(w).send('メッセージ');
            dmReceive(w).say('シマネコ：ないしょだよ', ['シマネコ：ないしょだよ']);
        },
    ],
    [
        'chat-l4-dm',
        'あてさきを聞き忘れ',
        '「だれに送る？」と聞いて、答えを変数「あてさき」に入れてから送る',
        (w) => {
            w.run(FLAG).ask(ASK, 'やあ').set('メッセージ', 'たろう：やあ').send('メッセージ');
            dmReceive(w).say('シマネコ：ないしょだよ', ['シマネコ：ないしょだよ']);
        },
    ],
    [
        'chat-l4-dm',
        '自分あての DM がまだ来ていない',
        '「あてさき」のセンサーの値が自分の名前（変数「なまえ」）と同じときだけ言う',
        (w) => {
            dmSend(w).send('メッセージ');
            dmReceive(w);
        },
    ],

    [
        'chat-l5-read-receipt',
        '答え',
        DONE,
        (w) => {
            receive(w, NM).say('やあ', ['やあ']).does('sound_playuntildone');
            w.run(CLICKED, neko).send('シマラビがよんだ');
            w.run(RECEIVED, onMessage('シマネコがよんだ')).say('既読');
        },
    ],
    [
        'chat-l5-read-receipt',
        '音を鳴らし忘れ',
        '相手のメッセージを言ったあと「Meow の音を鳴らす」',
        (w) => receive(w, NM).say('やあ', ['やあ']),
    ],
    [
        'chat-l5-read-receipt',
        '相手の「よんだ」がまだ届いていない',
        '「シマネコがよんだ」を受け取ったら',
        (w) => {
            receive(w, NM).say('やあ', ['やあ']).does('sound_play');
            w.run(CLICKED, neko).send('シマラビがよんだ');
        },
    ],

    ['chat-l5-ng-word', '答え', DONE, (w) => sends(checksNg(warned(w).ask('やあ', 'やあ')), 'やあ')],
    [
        'chat-l5-ng-word',
        '「もし」を 2 つ使った',
        DONE,
        (w) => {
            const script = w.run(FLAG).ask(ASK, 'ばか').does(LIST).does('control_if').say('その言葉は送れません');
            script.does('operator_not').does('control_if').ask('', 'やあ');
            sends(script.does(LIST).does('control_if').does('operator_not').does('control_if'), 'やあ').ask('やあ');
        },
    ],
    [
        'chat-l5-ng-word',
        '「でなければ」が無く、注意したあとで送る。旗を押し直して、ふつうの言葉だけを書いた',
        '入っていなければ、今までどおり送る',
        (w) => {
            const once = (text) => w.run(FLAG).ask(ASK, text).does(LIST).does('control_if');
            sends(once('ばか').say('その言葉は送れません'), 'ばか').ask('ばか');
            sends(once('やあ'), 'やあ').ask('やあ');
        },
    ],
    [
        'chat-l5-ng-word',
        'ふつうの言葉のあとのわるい言葉に、注意を言っている途中（このあと送るかもしれない）',
        NG,
        (w) =>
            checksNg(sends(checksNg(w.run(FLAG).ask(ASK, 'やあ')), 'やあ').ask('やあ', 'ばか')).say(
                'その言葉は送れません',
            ),
    ],
    [
        'chat-l5-ng-word',
        '最初のプログラムのまま',
        '入力した言葉がリスト「NGワード」に入っていたら',
        (w) => sends(w.run(FLAG).ask(ASK, 'やあ').does(FOREVER), 'やあ'),
    ],
    ['chat-l5-ng-word', 'わるい言葉を試し忘れ', NG, (w) => sends(checksNg(w.run(FLAG).ask(ASK, 'やあ')), 'やあ')],
    ['chat-l5-ng-word', 'ふつうの言葉を試し忘れ', '入っていなければ、今までどおり送る', (w) => warned(w)],
    ['chat-l5-ng-word', '言うが、送ってもいる', NG, (w) => sends(warned(w), 'ばか')],
    [
        'chat-l5-ng-word',
        '「もし」の中と外が逆',
        NG,
        (w) =>
            checksNg(sends(checksNg(w.run(FLAG).ask(ASK, 'ばか')), 'ばか').ask('ばか', 'やあ')).say(
                'その言葉は送れません',
            ),
    ],
    [
        'chat-l5-ng-word',
        '送ってしまったあとで直し、旗を押し直した',
        DONE,
        (w) => {
            sends(warned(w), 'ばか');
            sends(checksNg(warned(w).ask('', 'やあ')), 'やあ');
        },
    ],

    [
        'chat-l5-auto-reply',
        '答え（返事の言葉はちがってもよい）',
        DONE,
        (w) =>
            sends(
                w
                    .run(RECEIVED, onMessage(NM))
                    .does('sensing_current', { CURRENTMENU: 'HOUR' })
                    .does('operator_gt')
                    .does('control_if'),
                'おやすみ',
            ),
    ],
    [
        'chat-l5-auto-reply',
        'まだ相手から届いていない',
        '「シマネコのメッセージ」を受け取ったとき',
        (w) => chat(w, ['あ', 'い'], { send: true }),
    ],
    [
        'chat-l5-auto-reply',
        '昼なので返事が出ない',
        '変数「シマラビのメッセージ」を「もう寝ています。朝に返事します」にして',
        (w) =>
            w
                .run(RECEIVED, onMessage(NM))
                .does('sensing_current', { CURRENTMENU: 'HOUR' })
                .does('operator_gt')
                .does('control_if'),
    ],
    [
        'chat-l5-auto-reply',
        '時を調べずに返事した',
        '現在の時が 21 より大きければ',
        (w) => sends(w.run(RECEIVED, onMessage(NM)), 'おやすみ'),
    ],

    [
        'chat-l5-password',
        '答え',
        DONE,
        (w) => {
            password(w, 'さくら').sayForSecs('合言葉がちがいます');
            sends(password(w, 'もみじ').ask(ASK, 'やあ').does(FOREVER), 'やあ');
        },
    ],
    [
        'chat-l5-password',
        'ちがう合言葉を試し忘れ',
        'ちがえば「合言葉がちがいます」と言う',
        (w) => sends(password(w, 'もみじ').ask(ASK, 'やあ').does(FOREVER), 'やあ'),
    ],
    [
        'chat-l5-password',
        '合言葉をそのまま送った',
        '答えが「もみじ」なら、これまでのチャットを始め',
        (w) => {
            password(w, 'さくら').sayForSecs('合言葉がちがいます');
            sends(password(w, 'もみじ').does(FOREVER), 'もみじ').ask('もみじ', 'やあ');
        },
    ],

    [
        'chat-l5-stamp',
        '答え',
        DONE,
        (w) => {
            w.run(CLICKED).send('シマラビのスタンプ');
            costume(costume(receive(w, 'シマネコのスタンプ'), 'shimacat-b').does('control_wait'), 'shimacat-a');
        },
    ],
    [
        'chat-l5-stamp',
        '「次のコスチュームにする」を 2 回使った',
        DONE,
        (w) => {
            w.run(CLICKED).send('シマラビのスタンプ');
            receive(w, 'シマネコのスタンプ').does('looks_nextcostume').does('control_wait').does('looks_nextcostume');
        },
    ],
    [
        'chat-l5-stamp',
        'もどし忘れ',
        '「shimacat-a」にもどす',
        (w) => {
            w.run(CLICKED).send('シマラビのスタンプ');
            costume(receive(w, 'シマネコのスタンプ'), 'shimacat-b').does('control_wait');
        },
    ],
    [
        'chat-l5-stamp',
        '同じコスチュームに 2 回かえた',
        '「shimacat-a」にもどす',
        (w) => {
            w.run(CLICKED).send('シマラビのスタンプ');
            costume(costume(receive(w, 'シマネコのスタンプ'), 'shimacat-b').does('control_wait'), 'shimacat-b');
        },
    ],
    [
        'chat-l5-stamp',
        '相手のスタンプがまだ届いていない',
        '「シマネコのスタンプ」を受け取ったら',
        (w) => w.run(CLICKED).send('シマラビのスタンプ'),
    ],
];

describe('the marks of the course chat-wo-tsukurou', () => {
    // 列の数をそろえる（足りないと、jest が最後の引数に done を渡して待つ）
    const rows = SCENES.map(([id, name, words, play, snapshot = {}]) => [id, name, words, play, snapshot]);
    test.each(rows)('%s: %s', (id, name, words, play, snapshot) => {
        const world = new World(id, snapshot);
        play(world);
        expect(world.mark()).toBe(words);
        expect(world.satisfied()).toBe(words === DONE);
    });

    // 4-2: 「送る」を「ずっと」の中に入れ忘れたら、2 つを入れる言葉に ✓ を付けない
    test('chat-l4-send-repeat: both blocks must be inside "forever"', () => {
        const world = new World('chat-l4-send-repeat');
        chat(world, ['あ', 'い', 'う']);
        expect(world.doneWords()).toEqual(['「(シマラビのメッセージ) と聞いて待つ」を足す']);
        expect(world.mark()).toBe('何回でも送れるようにしよう');
    });

    test('every challenge but the readiness check has the phrases and an answer scene', () => {
        const course = COURSES.find((one) => one.id === 'chat-wo-tsukurou');
        const challenges = courseLessons(course).flatMap((lesson) => lesson.challenges);
        expect(challenges.filter((one) => !one.taskParts).map((one) => one.id)).toEqual(['chat-l0-readiness']);
        // 済みの 2-2・4-1 は task-parts.test.js と challenge-goals-task-parts.test.js が見る
        const others = ['chat-l0-readiness', 'chat-l2-timer', 'chat-l4-send-once'];
        const answered = SCENES.filter(([, , words]) => words === DONE).map(([id]) => id);
        expect(
            challenges.map((one) => one.id).filter((id) => !others.includes(id) && !answered.includes(id)),
        ).toEqual([]);
    });

    // 自分の作品が正しくても、相手が送らないと進まない言葉（パネルに「相手から送ってもらおう」を出す）
    test('knows the phrases that wait for the other side', () => {
        const course = COURSES.find((one) => one.id === 'chat-wo-tsukurou');
        const waiting = courseLessons(course)
            .flatMap((lesson) => lesson.challenges)
            .filter((one) => one.taskParts)
            .flatMap((one) =>
                one.taskParts.filter((part) => part.waitsForPartner).map((part) => [one.id, part.words.ja]),
            );
        expect(waiting).toEqual([
            ['chat-l3-mesh-variable', 'シマネコの気分（「シマネコのきぶん」のセンサーの値）を 2 秒言う'],
            ['chat-l4-both-ways', 'メッセージ「シマネコのメッセージ」を受け取ったら'],
            ['chat-l4-dm', '「あてさき」のセンサーの値が自分の名前（変数「なまえ」）と同じときだけ言う'],
            ['chat-l5-read-receipt', '相手のメッセージを言ったあと「Meow の音を鳴らす」'],
            ['chat-l5-read-receipt', '「シマネコがよんだ」を受け取ったら'],
            ['chat-l5-auto-reply', '「シマネコのメッセージ」を受け取ったとき'],
            ['chat-l5-stamp', '「シマネコのスタンプ」を受け取ったら'],
        ]);
    });
});
