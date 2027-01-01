/**
 * コース「きょうからプログラマー」の課題の文の言葉と条件（taskParts・#5860）を、生徒の作品の見立て
 * （test/helpers/lesson-task-parts-world.js）で確かめる: まちがえた所に印が付き、作り方がちがっても正しければ「できた！」。
 * 本物の VM で動かすテストは challenge-goals-programmer-parts.test.js。
 */
import { COURSES, courseLessons } from '../../../../src/lib/lessons/courses';
import { whenTrue } from '../../../../src/lib/lessons/goal';
import { CLICKED, FLAG, KEY, RECEIVED, World, onKey, onMessage } from '../../../helpers/lesson-task-parts-world';

const DONE = null;
const costumes = (count) => ({
    baselineCostumes: { cat: { isStage: false, count: 2, current: 0 } },
    costumes: { cat: { isStage: false, count, current: 1 } },
});
const moved = { positions: { cat: { x: 50, y: 0 } } };
const two = { spriteCount: 2 };
const penguin = { target: 'penguin', added: true };
const mouse = { target: 'mouse', added: true };

const chase = (script, times, towards = '_mouse_') =>
    script.does('motion_pointtowards', { TOWARDS: towards }, times).does('motion_movesteps', { STEPS: 10 }, times);
const backdrops = (script, names) =>
    names.reduce((s, name) => s.does('looks_switchbackdropto', { BACKDROP: name }), script);
const key1 = onKey('1');
const onStage = { ...key1, stage: true, target: 'stage' };
const SIX = ['Canyon', 'Arctic', 'Canyon', 'Arctic', 'Canyon', 'Arctic'];
const mouseGoes = (w, times = 60) => w.run(FLAG, mouse).does('motion_goto', { TO: '_mouse_' }, times);
const looksForMouse = (script) => script.does('sensing_touchingobject', { TOUCHINGOBJECTMENU: 'Mouse1' }, 60);
// 「（ ）に触れた」が「はい」になった
const touches = (script) => script.does(whenTrue('sensing_touchingobject'), { TOUCHINGOBJECTMENU: 'Mouse1' });
const catChases = (w, { caught = true, towards = 'Mouse1', hat = FLAG } = {}) => {
    const script = looksForMouse(chase(w.run(hat), 60, towards));
    return caught ? touches(script).say('つかまえた！') : script;
};
const clickThreeTimes =
    (name, say = 'say') =>
    (w) => {
        for (let i = 1; i <= 3; i += 1) {
            const script = w.run(CLICKED).does('data_changevariableby', { VARIABLE: name, VALUE: 1 });
            w.setVariable(name, i);
            script[say](i);
        }
    };
const askThreeTimes = (name, hat) => (w) => {
    ['a', 'b', 'c'].forEach((text, i) => {
        w.run(hat).ask('メッセージは？', text).does('data_addtolist');
        w.setVariable(name, ['a', 'b', 'c'].slice(0, i + 1), 'list');
    });
};
const TURN = 'motion_turnright';
const RANDOM = ['motion_goto', { TO: '_random_' }];

// [チャレンジ, 場面, 印の付く言葉（DONE =「できた！」）, 動かし方, 作品の状態]
const SCENES = [
    [
        'blocks-l0-click-block',
        '答え',
        DONE,
        (w) => w.run(null, { click: true, palette: true }).does('motion_movesteps'),
    ],
    [
        'blocks-l0-click-block',
        'スクリプトエリアに置いて押した',
        '「10 歩動かす」を押してみよう',
        (w) => w.run(null, { click: true }).does('motion_movesteps'),
    ],

    ['blocks-l0-snap', '答え', DONE, (w) => w.run(null, { click: true }).does('motion_movesteps').does(TURN)],
    [
        'blocks-l0-snap',
        '「15 度回す」を置き忘れ',
        '「15 度回す」',
        (w) => w.run(null, { click: true }).does('motion_movesteps'),
    ],
    [
        'blocks-l0-snap',
        '別々に押した',
        'くっつけて押そう',
        (w) => {
            w.run(null, { click: true }).does('motion_movesteps');
            w.run(null, { click: true }).does(TURN);
        },
    ],

    ['blocks-l0-flag', '答え', DONE, (w) => w.run(FLAG).does('motion_movesteps').does(TURN)],
    ['blocks-l0-flag', 'くっついていない', 'いちばん上にくっつけて', (w) => w.run(FLAG)],
    [
        'blocks-l0-flag',
        '旗でなくスクリプトを押した',
        '緑の旗（ステージの左上の旗）を押そう',
        (w) => w.run(FLAG, { click: true }).does('motion_movesteps'),
    ],

    [
        'blocks-l0-change-number',
        '答え',
        DONE,
        (w) =>
            w
                .run(FLAG)
                .does(TURN, { DEGREES: 90 })
                .does(...RANDOM),
    ],
    [
        'blocks-l0-change-number',
        '100 に変えた',
        '「15」を「90」に変えて',
        (w) =>
            w
                .run(FLAG)
                .does(TURN, { DEGREES: 100 })
                .does(...RANDOM),
    ],
    [
        'blocks-l0-change-number',
        '▼ を変え忘れ',
        '「どこかの場所」をえらぼう',
        (w) => w.run(FLAG).does(TURN, { DEGREES: 90 }).does('motion_goto', { TO: '_mouse_' }),
    ],
    [
        'blocks-l0-change-number',
        '旗でなくスクリプトを押した',
        '緑の旗を押そう',
        (w) =>
            w
                .run(FLAG, { click: true })
                .does(TURN, { DEGREES: 90 })
                .does(...RANDOM),
    ],
    [
        'blocks-l0-change-number',
        '旗は変える前に押しただけ',
        '緑の旗を押そう',
        (w) => {
            w.run(FLAG)
                .does(TURN, { DEGREES: 100 })
                .does(...RANDOM);
            w.run(FLAG, { click: true })
                .does(TURN, { DEGREES: 90 })
                .does(...RANDOM);
        },
    ],

    ['blocks-l1-key-sound', '答え', DONE, (w) => w.run(KEY, onKey('space')).does('sound_playuntildone')],
    [
        'blocks-l1-key-sound',
        '別のキーにした',
        'スペースキーを押したら',
        (w) => w.run(KEY, onKey('a')).does('sound_playuntildone'),
    ],
    [
        'blocks-l1-key-sound',
        'スクリプトを押して試した',
        'スペースキーを押したら',
        (w) => w.run(KEY, { ...onKey('space'), click: true }).does('sound_playuntildone'),
    ],
    ['blocks-l1-key-sound', '音の代わりに言う', '「ニャー」と鳴く', (w) => w.run(KEY, onKey('space')).say('ニャー')],
    ['blocks-l1-key-sound', '音がはなれている', '「ニャー」と鳴く', (w) => w.run(KEY, onKey('space'))],

    [
        'blocks-l1-arrow-move',
        '答え',
        DONE,
        (w) => {
            w.run(KEY, onKey('up arrow')).does('motion_changeyby', { DY: 10 });
            w.run(KEY, onKey('down arrow')).does('motion_changeyby', { DY: -10 });
        },
    ],
    [
        'blocks-l1-arrow-move',
        '下が +10 のまま',
        '下向き矢印キーで下へ',
        (w) => {
            w.run(KEY, onKey('up arrow')).does('motion_changeyby', { DY: 10 });
            w.run(KEY, onKey('down arrow')).does('motion_changeyby', { DY: 10 });
        },
    ],
    [
        'blocks-l1-arrow-move',
        '下を試していない',
        '下向き矢印キーで下へ',
        (w) => w.run(KEY, onKey('up arrow')).does('motion_changeyby', { DY: 10 }),
    ],
    [
        'blocks-l1-arrow-move',
        '▼ を変えず、上向きが 2 つ',
        '下向き矢印キーで下へ',
        (w) => {
            w.run(KEY, onKey('up arrow')).does('motion_changeyby', { DY: 10 });
            w.run(KEY, onKey('up arrow')).does('motion_changeyby', { DY: -10 });
        },
    ],
    [
        'blocks-l1-arrow-move',
        'x 座標を変えた',
        '上向き矢印キーで上へ',
        (w) => {
            w.run(KEY, onKey('up arrow')).does('motion_changexby', { DX: 10 });
            w.run(KEY, onKey('down arrow')).does('motion_changexby', { DX: -10 });
        },
    ],
    [
        'blocks-l1-arrow-move',
        '上はできたあと、下を +10 のまま押し続けてから直した（古い記録が消える）',
        DONE,
        (w) => {
            w.run(KEY, onKey('up arrow')).does('motion_changeyby', { DY: 10 });
            for (let i = 0; i < 205; i += 1) {
                w.run(KEY, onKey('down arrow')).does('motion_changeyby', { DY: 10 });
            }
            w.run(KEY, onKey('down arrow')).does('motion_changeyby', { DY: -10 });
        },
    ],

    [
        'blocks-l1-click-say',
        '答え',
        DONE,
        (w) => w.run(CLICKED).sayForSecs('こんにちは！').does('looks_nextcostume'),
        costumes(3),
    ],
    [
        'blocks-l1-click-say',
        'コスチュームを足し忘れ',
        '好きなコスチュームを足して',
        (w) => w.run(CLICKED).sayForSecs('こんにちは！').does('looks_nextcostume'),
        costumes(2),
    ],
    [
        'blocks-l1-click-say',
        '「次のコスチュームにする」を忘れ',
        '見た目がかわる',
        (w) => w.run(CLICKED).sayForSecs('こんにちは！'),
        costumes(3),
    ],
    [
        'blocks-l1-click-say',
        '旗で動かした',
        '押したら',
        (w) => w.run(FLAG).sayForSecs('こんにちは！').does('looks_nextcostume'),
        costumes(3),
    ],
    [
        'blocks-l1-click-say',
        '言う文字がちがう',
        DONE,
        (w) => w.run(CLICKED).sayForSecs('hello').does('looks_nextcostume'),
        costumes(3),
    ],

    ['blocks-l1-repeat', '答え', DONE, (w) => backdrops(w.run(KEY, onStage), SIX)],
    [
        'blocks-l1-repeat',
        'Canyon だけ',
        '「Arctic」という名前の背景',
        (w) => backdrops(w.run(KEY, onStage), Array(6).fill('Canyon')),
    ],
    [
        'blocks-l1-repeat',
        'ほかの背景',
        '「Canyon」という名前の背景',
        (w) => backdrops(w.run(KEY, onStage), Array(6).fill('backdrop1')),
    ],
    [
        'blocks-l1-repeat',
        'くり返しの外（1 回だけ）',
        '3 回かわる',
        (w) => backdrops(w.run(KEY, onStage), ['Canyon', 'Arctic']),
    ],
    [
        'blocks-l1-repeat',
        '旗で動かした',
        '1 のキーを押したら',
        (w) => backdrops(w.run(FLAG, { stage: true, target: 'stage' }), SIX),
    ],
    ['blocks-l1-repeat', 'ネコに書いた', DONE, (w) => backdrops(w.run(KEY, key1), SIX)],
    [
        'blocks-l1-repeat',
        '背景を 2 回足して Canyon2 を選んだ',
        DONE,
        (w) =>
            backdrops(
                w.run(KEY, onStage),
                SIX.map((name) => name.replace('Canyon', 'Canyon2')),
            ),
    ],

    ['blocks-l2-chase', '答え', DONE, (w) => chase(w.run(FLAG).does('control_forever'), 90), moved],
    ['blocks-l2-chase', '「ずっと」を忘れ', 'ずっと追いかける', (w) => chase(w.run(FLAG), 1), moved],
    [
        'blocks-l2-chase',
        '「ずっと」を忘れ、旗を 12 回押した',
        'ずっと追いかける',
        (w) => {
            for (let i = 0; i < 12; i += 1) chase(w.run(FLAG), 1);
        },
        moved,
    ],
    [
        'blocks-l2-chase',
        '「10 歩動かす」が無い',
        'ずっと追いかける',
        (w) => w.run(FLAG).does('motion_pointtowards', { TOWARDS: '_mouse_' }, 90),
    ],
    [
        'blocks-l2-chase',
        '「へ行く」を使った',
        'ネコがマウスのポインターを',
        (w) => w.run(FLAG).does('motion_goto', { TO: '_mouse_' }, 90),
        moved,
    ],
    [
        'blocks-l2-chase',
        'ネコを押して始めた',
        '緑の旗を押したら',
        (w) => chase(w.run(CLICKED).does('control_forever'), 90),
        moved,
    ],
    ['blocks-l2-chase', '「10 回くり返す」（動き続ける）', DONE, (w) => chase(w.run(FLAG), 10), moved],
    [
        'blocks-l2-chase',
        '保存した作品を読みこんで続けた（id が変わる）',
        DONE,
        (w) => chase(w.run(FLAG, { target: 'cat2' }), 90),
        { positions: { cat2: { x: 90, y: 0 } }, baselinePositions: { cat2: { x: 0, y: 0 } } },
    ],

    ...['say', 'sayForSecs'].map((say) => [
        'blocks-l1-if',
        `答え（${say}）`,
        DONE,
        (w) => w.run(FLAG).does('sensing_touchingobject', {}, 9)[say]('さわってみて')[say]('くすぐったい！'),
    ]),
    [
        'blocks-l1-if',
        'さわったほうを試し忘れ',
        'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」と言う',
        (w) => w.run(FLAG).does('sensing_touchingobject', {}, 9).say('さわってみて'),
    ],
    [
        'blocks-l1-if',
        '「さわってみて」へ書きかえ忘れ',
        'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」と言う',
        (w) => w.run(FLAG).does('sensing_touchingobject', {}, 9).say('くすぐったい！').say('くすぐったい！'),
    ],
    [
        'blocks-l1-if',
        'キーで始めた（文に「旗」は無い）',
        DONE,
        (w) =>
            w
                .run(KEY, onKey('space'))
                .does('sensing_touchingobject', {}, 9)
                .say('さわってみて')
                .say('くすぐったい！'),
    ],

    [
        'blocks-l1-ask-answer',
        '答え',
        DONE,
        (w) =>
            w
                .run(CLICKED)
                .does('sensing_resettimer')
                .ask('なまえは？', 'たろう')
                .does('sensing_timer')
                .sayForSecs('3秒でした')
                .does('sensing_answer')
                .sayForSecs('たろう'),
    ],
    [
        'blocks-l1-ask-answer',
        '「答え」を文字で書いた',
        '答えた名前',
        (w) =>
            w
                .run(CLICKED)
                .does('sensing_resettimer')
                .ask('q', 'たろう')
                .does('sensing_timer')
                .say('3秒でした')
                .say('答え'),
    ],
    [
        'blocks-l1-ask-answer',
        '秒数を言い忘れ',
        '答えるまでにかかった秒数を言う',
        (w) => w.run(CLICKED).does('sensing_resettimer').ask('q', 'たろう').say('たろう'),
    ],
    [
        'blocks-l1-ask-answer',
        'リセットを忘れ',
        '答えるまでにかかった秒数を言う',
        (w) => w.run(CLICKED).ask('q', 'たろう').does('sensing_timer').say('30秒').say('たろう'),
    ],
    [
        'blocks-l1-ask-answer',
        '名前と秒数を 1 つの「言う」でつないだ',
        DONE,
        (w) =>
            w
                .run(CLICKED)
                .does('sensing_resettimer')
                .ask('q', 'たろう')
                .does('sensing_timer')
                .say('たろうは3秒でした'),
    ],
    [
        'blocks-l1-ask-answer',
        'らんに何も書かず ✓',
        '答えた名前',
        (w) => w.run(CLICKED).does('sensing_resettimer').ask('q', '').does('sensing_timer').say('3秒でした'),
    ],
    [
        'blocks-l1-ask-answer',
        '旗で始めた',
        'ネコを押したら',
        (w) => w.run(FLAG).does('sensing_resettimer').ask('q', 'たろう').does('sensing_timer').say('たろう3秒'),
    ],

    [
        'blocks-l1-quiz',
        '答え',
        DONE,
        (w) => {
            w.run(CLICKED).ask('4+3=?', '7').sayForSecs('正解です');
            w.run(CLICKED).ask('4+3=?', '5').sayForSecs('ちがいます');
        },
    ],
    [
        'blocks-l1-quiz',
        '旗で始めた',
        'ネコを押したら',
        (w) => {
            w.run(FLAG).ask('4+3=?', '7').say('正解です');
            w.run(FLAG).ask('4+3=?', '5').say('ちがいます');
        },
    ],
    [
        'blocks-l1-quiz',
        'ちがう数を試し忘れ',
        'ちがえば「ちがいます」と言う',
        (w) => w.run(CLICKED).ask('4+3=?', '7').say('正解です'),
    ],
    [
        'blocks-l1-quiz',
        'いつも「ちがいます」',
        '7 なら「正解です」',
        (w) => {
            w.run(CLICKED).ask('4+3=?', '7').say('ちがいます');
            w.run(CLICKED).ask('4+3=?', '5').say('ちがいます');
        },
    ],

    ['blocks-l1-count', '答え', DONE, clickThreeTimes('回数')],
    ['blocks-l1-count', '変数を「かず」と名づけた', DONE, clickThreeTimes('かず')],
    ['blocks-l1-count', '「2 秒言う」', DONE, clickThreeTimes('回数', 'sayForSecs')],
    [
        'blocks-l1-count',
        'まだ 1 回しか押していない',
        '3 回押してみよう',
        (w) => {
            const script = w.run(CLICKED).does('data_changevariableby', { VARIABLE: '回数', VALUE: 1 });
            w.setVariable('回数', 1);
            script.say(1);
        },
    ],
    [
        'blocks-l1-count',
        '旗で数えた（ネコを押さない）',
        'ネコを押した回数を数えて',
        (w) => {
            const script = w.run(FLAG).does('data_changevariableby', { VARIABLE: '回数', VALUE: 3 });
            w.setVariable('回数', 3);
            script.say(3);
        },
    ],
    [
        'blocks-l1-count',
        '数でなく文字を言った',
        'その数を言う',
        (w) => {
            const script = w.run(CLICKED).does('data_changevariableby', { VARIABLE: '回数', VALUE: 1 });
            w.setVariable('回数', 1);
            w.setVariable('メモ', '回数');
            script.say('回数');
        },
    ],
    [
        'blocks-l1-count',
        '言うのは、ずっと動く別のスクリプト',
        DONE,
        (w) => {
            const teller = w.run(FLAG).does('control_forever');
            for (let i = 1; i <= 3; i += 1) {
                w.run(CLICKED).does('data_changevariableby', { VARIABLE: '回数', VALUE: 1 });
                w.setVariable('回数', i);
                teller.say(i);
            }
        },
    ],

    ...['say', 'sayForSecs'].flatMap((say) =>
        ['event_broadcast', 'event_broadcastandwait'].map((send) => [
            'blocks-l1-broadcast',
            `答え（${send}・${say}）`,
            DONE,
            (w) => {
                w.run(CLICKED).does(send, { BROADCAST_OPTION: 'あいさつ' });
                w.run(RECEIVED, { ...onMessage('あいさつ'), ...penguin })[say]('やあ！');
            },
            two,
        ]),
    ),
    [
        'blocks-l1-broadcast',
        'ペンギンを足し忘れ',
        'ペンギンを足して',
        (w) => w.run(CLICKED).does('event_broadcast', { BROADCAST_OPTION: 'あいさつ' }),
    ],
    [
        'blocks-l1-broadcast',
        'メッセージの名前がちがう',
        'ペンギンが「やあ！」と言う',
        (w) => w.run(CLICKED).does('event_broadcast', { BROADCAST_OPTION: 'メッセージ1' }),
        two,
    ],
    [
        'blocks-l1-broadcast',
        'ペンギンのプログラムをネコに書いた',
        'ペンギンが「やあ！」と言う',
        (w) => {
            w.run(CLICKED).does('event_broadcast', { BROADCAST_OPTION: 'あいさつ' });
            w.run(RECEIVED, onMessage('あいさつ')).say('やあ！');
        },
        two,
    ],
    [
        'blocks-l1-broadcast',
        '合図を使わず、ペンギンを押したら言う',
        'ネコを押したら',
        (w) => w.run(CLICKED, penguin).say('やあ！'),
        two,
    ],

    [
        'blocks-l3-catch',
        '答え',
        DONE,
        (w) => {
            mouseGoes(w);
            catChases(w);
        },
        two,
    ],
    ['blocks-l3-catch', 'ネズミを足し忘れ', 'ネズミを足して', (w) => catChases(w)],
    [
        'blocks-l3-catch',
        'ネズミのプログラムが無い',
        'ネズミがマウスのポインターについていく',
        (w) => catChases(w),
        two,
    ],
    [
        'blocks-l3-catch',
        'ネコがマウスのポインターを向く',
        'ネコはネズミを追いかけて',
        (w) => {
            mouseGoes(w);
            catChases(w, { towards: '_mouse_' });
        },
        two,
    ],
    [
        'blocks-l3-catch',
        'ネコが向くだけで動かない',
        'ネコはネズミを追いかけて',
        (w) => {
            mouseGoes(w);
            touches(looksForMouse(w.run(FLAG).does('motion_pointtowards', { TOWARDS: 'Mouse1' }, 60))).say(
                'つかまえた！',
            );
        },
        two,
    ],
    [
        'blocks-l3-catch',
        'まだつかまえていない',
        'つかまえたら「つかまえた！」と言う',
        (w) => {
            mouseGoes(w);
            catChases(w, { caught: false });
        },
        two,
    ],
    [
        'blocks-l3-catch',
        'ネズミのプログラムをネコに書いた',
        'ネズミがマウスのポインターについていく',
        (w) => {
            w.run(FLAG).does('motion_goto', { TO: '_mouse_' }, 60);
            catChases(w);
        },
        two,
    ],
    [
        'blocks-l3-catch',
        'ネズミの「ずっと」を忘れ',
        'ネズミがマウスのポインターについていく',
        (w) => {
            mouseGoes(w, 1);
            catChases(w);
        },
        two,
    ],
    [
        'blocks-l3-catch',
        'ネズミを「向ける」と「動かす」で作った',
        DONE,
        (w) => {
            chase(w.run(FLAG, mouse), 60);
            catChases(w);
        },
        two,
    ],
    [
        'blocks-l3-catch',
        'ネズミを「x座標を (マウスのx座標) にする」で作った',
        DONE,
        (w) => {
            w.run(FLAG, mouse)
                .does('sensing_mousex', {}, 60)
                .does('motion_setx', {}, 60)
                .does('sensing_mousey', {}, 60)
                .does('motion_sety', {}, 60);
            catChases(w);
        },
        two,
    ],
    [
        'blocks-l3-catch',
        'ネコが始めに「まて！」と言う',
        DONE,
        (w) => {
            mouseGoes(w);
            touches(looksForMouse(chase(w.run(FLAG).say('まて！'), 60, 'Mouse1'))).say('つかまえた！');
        },
        two,
    ],
    [
        'blocks-l3-catch',
        '始めに「まて！」と言っただけで、まだつかまえていない',
        'つかまえたら「つかまえた！」と言う',
        (w) => {
            mouseGoes(w);
            looksForMouse(chase(w.run(FLAG).say('まて！'), 60, 'Mouse1'));
        },
        two,
    ],
    [
        'blocks-l3-catch',
        '「言う」が「もし」の外にあり、つかまえなくても言う',
        'つかまえたら「つかまえた！」と言う',
        (w) => {
            mouseGoes(w);
            catChases(w, { caught: false }).say('つかまえた！');
        },
        two,
    ],
    [
        'blocks-l3-catch',
        '「まて！」のあと、「もし」の外でずっと言い、そのうちにふれた',
        'つかまえたら「つかまえた！」と言う',
        (w) => {
            mouseGoes(w);
            const cat = looksForMouse(chase(w.run(FLAG).say('まて！'), 60, 'Mouse1')).say('つかまえた！');
            touches(cat).say('つかまえた！');
        },
        two,
    ],
    [
        'blocks-l3-catch',
        'ネコは向くだけで、「10 歩動かす」はネズミにだけある',
        'ネコはネズミを追いかけて',
        (w) => {
            chase(w.run(FLAG, mouse), 60);
            touches(looksForMouse(w.run(FLAG).does('motion_pointtowards', { TOWARDS: 'Mouse1' }, 60))).say(
                'つかまえた！',
            );
        },
        two,
    ],

    [
        'blocks-l1-speak',
        '答え',
        DONE,
        (w) => {
            w.extensions.add('text2speech');
            w.run(CLICKED).does('text2speech_speakAndWait');
        },
    ],
    [
        'blocks-l1-speak',
        '旗でしゃべる',
        'ネコを押したら',
        (w) => {
            w.extensions.add('text2speech');
            w.run(FLAG).does('text2speech_speakAndWait');
        },
    ],
    [
        'blocks-l1-speak',
        '「言う」を使った',
        '「ボタンが押されました」としゃべる',
        (w) => {
            w.extensions.add('text2speech');
            w.run(CLICKED).say('ボタンが押されました');
        },
    ],

    ['blocks-l1-message-list', '答え', DONE, askThreeTimes('トーク', CLICKED)],
    ['blocks-l1-message-list', 'リストを「とーく」と名づけた', DONE, askThreeTimes('とーく', CLICKED)],
    ['blocks-l1-message-list', '旗で聞いた', 'ネコを押したら', askThreeTimes('トーク', FLAG)],
    [
        'blocks-l1-message-list',
        '「答え」という文字をためた',
        '答えをリスト「トーク」にためよう',
        (w) => {
            w.run(CLICKED).ask('メッセージは？', 'a').does('data_addtolist');
            w.setVariable('トーク', ['答え'], 'list');
        },
    ],
    [
        'blocks-l1-message-list',
        'まだ 1 つ',
        '3 つためてみよう',
        (w) => {
            w.run(CLICKED).ask('メッセージは？', 'a').does('data_addtolist');
            w.setVariable('トーク', ['a'], 'list');
        },
    ],
];

describe('the phrase that is marked in the course "kyou-kara-programmer"', () => {
    // 引数の数をそろえる（足りないと、jest が最後の引数に done を渡して、呼ばれるのを待つ）
    const cases = SCENES.map(([id, scene, want, play, snapshot = {}]) => [id, scene, want, play, snapshot]);

    test.each(cases)('%s: %s', (id, scene, want, play, snapshot) => {
        const world = new World(id, snapshot);
        play(world);
        expect(world.mark()).toBe(want);
    });

    // 合意した絵（1-3）: コスチュームが 1 つだけなら「次のコスチュームにする」が動いても、見た目はかわらない
    test('blocks-l1-click-say: the look is not done until a costume is added', () => {
        const world = new World('blocks-l1-click-say', costumes(2));
        world.run(CLICKED).sayForSecs('こんにちは！').does('looks_nextcostume');
        expect(world.doneWords()).toEqual(['押したら', '「こんにちは！」と言って']);
        expect(world.mark()).toBe('好きなコスチュームを足して');

        // 動かしてからコスチュームを足しても、動かし直さずに「できた！」
        Object.assign(world.snapshot, costumes(3));
        expect(world.mark()).toBe(DONE);
        expect(world.satisfied()).toBe(true);
    });

    test('every challenge has the parts but the four that show no button', () => {
        const course = COURSES.find(({ id }) => id === 'kyou-kara-programmer');
        const challenges = courseLessons(course).flatMap((lesson) => lesson.challenges);
        expect(challenges.filter((c) => !c.taskParts).map((c) => c.id)).toEqual([
            'blocks-l0-where',
            'blocks-l0-drag-cat',
            'blocks-l0-tabs',
            'blocks-l0-sprite-backdrop',
        ]);
        const scenes = new Set(SCENES.map(([id]) => id));
        expect(challenges.filter((c) => c.taskParts && !scenes.has(c.id))).toEqual([]);
    });
});
