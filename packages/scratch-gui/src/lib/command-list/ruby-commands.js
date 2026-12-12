// === Smalruby: This file is Smalruby-specific (the commands of the Ruby tab in the command list) ===
//
// The commands of the Ruby tab for the command list (#3041), in Ruby version 2
// (`when_flag_clicked do`, not the `self.when(:flag_clicked)` of version 1).
// The Ruby tab shows the list in a lesson, narrowed to the blocks of the
// challenge (`opcodes` of a command against the `allowedBlocks` of the
// challenge), as the block palette is. The categories are the ones of the block
// palette, in its order and colors, so a command is where its block is.
//
// A command is written with an example value (`move(10)`), not a blank `□`:
// a `□` is not Ruby, and the Ruby tab has no message for one left.
import { allowedBlocksToIds } from '../lesson-dynamic-categories';
import { defineCommandLanguage, narrowCommandLanguage } from './command-list';

/** The categories of the block palette, in its order and colors. */
const RUBY_COMMAND_CATEGORIES = [
    { id: 'motion', color: '#4C97FF' },
    { id: 'looks', color: '#9966FF' },
    { id: 'sound', color: '#CF63CF' },
    { id: 'events', color: '#FFBF00' },
    { id: 'control', color: '#FFAB19' },
    { id: 'sensing', color: '#5CB1D6' },
    { id: 'operators', color: '#59C059' },
    { id: 'variables', color: '#FF8C1A' },
    { id: 'lists', color: '#FF661A' },
    // The extensions come after the blocks, in the order of the library of extensions,
    // in the color the palette gives an extension of its own (`defaultExtensionColors`).
    { id: 'music', color: '#0FBD8C' },
    { id: 'pen', color: '#0FBD8C' },
];

/**
 * A command of the Ruby tab.
 * @param {string} id - The id.
 * @param {string} category - The category.
 * @param {string} kind - `statement` or `value`.
 * @param {string} text - The Ruby it puts.
 * @param {string} name - What it does, in Japanese (shown above it in the furigana mode, and searched).
 * @param {string} reading - Words to find it by, in hiragana and English.
 * @param {Array<string>} opcodes - The blocks it is.
 * @returns {object} The command.
 */
const command = (id, category, kind, text, name, reading, opcodes) => ({
    id,
    category,
    kind,
    text,
    name,
    reading,
    opcodes,
});

const RUBY_COMMANDS = [
    // Motion
    command('move', 'motion', 'statement', 'move(10)', '10 歩動かす', 'うごかす ほ', ['motion_movesteps']),
    command('turn-right', 'motion', 'statement', 'turn_right(15)', '右に 15 度回す', 'みぎ まわす かいてん', [
        'motion_turnright',
    ]),
    command('turn-left', 'motion', 'statement', 'turn_left(15)', '左に 15 度回す', 'ひだり まわす かいてん', [
        'motion_turnleft',
    ]),
    command('go-to', 'motion', 'statement', 'go_to("_random_")', 'どこかの場所へ行く', 'いく ばしょ ランダム', [
        'motion_goto',
    ]),
    command(
        'go-to-xy',
        'motion',
        'statement',
        'go_to([0, 0])',
        'x 座標を 0、y 座標を 0 にする',
        'いく ばしょ ざひょう',
        ['motion_gotoxy'],
    ),
    command(
        'point-towards',
        'motion',
        'statement',
        'point_towards("_mouse_")',
        'マウスのポインターへ向ける',
        'むける ほうこう',
        ['motion_pointtowards'],
    ),
    command(
        'change-x',
        'motion',
        'statement',
        'self.x += 10',
        'x 座標を 10 ずつ変える',
        'えっくすざひょう かえる よこ',
        ['motion_changexby'],
    ),
    command('change-y', 'motion', 'statement', 'self.y += 10', 'y 座標を 10 ずつ変える', 'わいざひょう かえる うえ', [
        'motion_changeyby',
    ]),
    // Looks
    command(
        'say-for-secs',
        'looks',
        'statement',
        'say("こんにちは！", 2)',
        '「こんにちは！」と 2 秒言う',
        'いう びょう',
        ['looks_sayforsecs'],
    ),
    command('say', 'looks', 'statement', 'say("こんにちは！")', '「こんにちは！」と言う', 'いう', ['looks_say']),
    command(
        'switch-costume',
        'looks',
        'statement',
        'switch_costume("costume1")',
        'コスチュームにする',
        'こすちゅーむ',
        ['looks_switchcostumeto'],
    ),
    command('next-costume', 'looks', 'statement', 'next_costume', '次のコスチュームにする', 'つぎ こすちゅーむ', [
        'looks_nextcostume',
    ]),
    command('switch-backdrop', 'looks', 'statement', 'switch_backdrop("backdrop1")', '背景にする', 'はいけい', [
        'looks_switchbackdropto',
    ]),
    command('show', 'looks', 'statement', 'show', '表示する', 'ひょうじ みせる', ['looks_show']),
    command('hide', 'looks', 'statement', 'hide', '隠す', 'かくす', ['looks_hide']),
    // Sound
    command('play', 'sound', 'statement', 'play("Meow")', '音を鳴らす', 'おと ならす', ['sound_play']),
    command(
        'play-until-done',
        'sound',
        'statement',
        'play_until_done("Meow")',
        '終わるまで音を鳴らす',
        'おと ならす おわるまで',
        ['sound_playuntildone'],
    ),
    // Events
    command(
        'when-flag-clicked',
        'events',
        'statement',
        'when_flag_clicked do\nend',
        '旗が押されたとき',
        'はた おされたとき',
        ['event_whenflagclicked'],
    ),
    command(
        'when-key-pressed',
        'events',
        'statement',
        'when_key_pressed("space") do\nend',
        'スペースキーが押されたとき',
        'きー おされたとき',
        ['event_whenkeypressed'],
    ),
    command(
        'when-clicked',
        'events',
        'statement',
        'when_clicked do\nend',
        'このスプライトが押されたとき',
        'すぷらいと おされたとき くりっく',
        ['event_whenthisspriteclicked'],
    ),
    command(
        'when-receive',
        'events',
        'statement',
        'when_receive("message1") do\nend',
        'メッセージを受け取ったとき',
        'めっせーじ うけとったとき',
        ['event_whenbroadcastreceived'],
    ),
    command('broadcast', 'events', 'statement', 'broadcast("message1")', 'メッセージを送る', 'めっせーじ おくる', [
        'event_broadcast',
    ]),
    command(
        'broadcast-and-wait',
        'events',
        'statement',
        'broadcast_and_wait("message1")',
        'メッセージを送って待つ',
        'めっせーじ おくる まつ',
        ['event_broadcastandwait'],
    ),
    // Control
    command('sleep', 'control', 'statement', 'sleep(1)', '1 秒待つ', 'まつ びょう', ['control_wait']),
    command('times', 'control', 'statement', '10.times do\nend', '10 回繰り返す', 'くりかえす かい', [
        'control_repeat',
    ]),
    command('loop', 'control', 'statement', 'loop do\nend', 'ずっと', 'ずっと くりかえす', ['control_forever']),
    command('if', 'control', 'statement', 'if x > 0\nend', 'もし〜なら', 'もし じょうけん', ['control_if']),
    command(
        'if-else',
        'control',
        'statement',
        'if x > 0\nelse\nend',
        'もし〜なら、でなければ',
        'もし でなければ じょうけん',
        ['control_if_else'],
    ),
    command('wait-until', 'control', 'statement', 'wait until x > 0', '〜まで待つ', 'まつ まで', [
        'control_wait_until',
    ]),
    command('until', 'control', 'statement', 'until x > 0\nend', '〜まで繰り返す', 'くりかえす まで', [
        'control_repeat_until',
    ]),
    command(
        'when-start-as-a-clone',
        'control',
        'statement',
        'when_start_as_a_clone do\nend',
        'クローンされたとき',
        'くろーん されたとき',
        ['control_start_as_clone'],
    ),
    command(
        'create-clone',
        'control',
        'statement',
        'create_clone("_myself_")',
        '自分のクローンを作る',
        'くろーん つくる',
        ['control_create_clone_of'],
    ),
    command(
        'delete-this-clone',
        'control',
        'statement',
        'delete_this_clone',
        'このクローンを削除する',
        'くろーん さくじょ けす',
        ['control_delete_this_clone'],
    ),
    // Sensing
    command('ask', 'sensing', 'statement', 'ask("あなたの名前は？")', '聞いて待つ', 'きく まつ しつもん', [
        'sensing_askandwait',
    ]),
    command('answer', 'sensing', 'value', 'answer', '答え', 'こたえ', ['sensing_answer']),
    command(
        'touching',
        'sensing',
        'value',
        'touching?("_mouse_")',
        'マウスのポインターに触れた',
        'ふれた さわった まうす',
        ['sensing_touchingobject'],
    ),
    command('timer', 'sensing', 'value', 'timer.value', 'タイマー', 'たいまー じかん', ['sensing_timer']),
    command('reset-timer', 'sensing', 'statement', 'timer.reset', 'タイマーをリセット', 'たいまー りせっと', [
        'sensing_resettimer',
    ]),
    command('current-year', 'sensing', 'value', 'Time.now.year', '今の年', 'いま とし じかん', ['sensing_current']),
    // Operators
    command('add', 'operators', 'value', 'x + 1', 'x に 1 を足す', 'たす たしざん けいさん', ['operator_add']),
    command('subtract', 'operators', 'value', 'x - 1', 'x から 1 を引く', 'ひく ひきざん けいさん', [
        'operator_subtract',
    ]),
    command('multiply', 'operators', 'value', 'x * 2', 'x に 2 を掛ける', 'かける かけざん けいさん', [
        'operator_multiply',
    ]),
    command('divide', 'operators', 'value', '360 / 4', '360 を 4 で割る', 'わる わりざん けいさん', [
        'operator_divide',
    ]),
    command('greater', 'operators', 'value', 'x > 50', '〜より大きい', 'おおきい くらべる', ['operator_gt']),
    command('less', 'operators', 'value', 'x < 50', '〜より小さい', 'ちいさい くらべる', ['operator_lt']),
    command('equal', 'operators', 'value', 'x == 50', '〜と等しい', 'ひとしい おなじ くらべる', ['operator_equals']),
    command('and', 'operators', 'value', 'x > 0 && y > 0', '〜かつ〜', 'かつ', ['operator_and']),
    command('random', 'operators', 'value', 'rand(1..10)', '1 から 10 までの乱数', 'らんすう ランダム', [
        'operator_random',
    ]),
    command('join', 'operators', 'value', '"りんご" + "バナナ"', '〜と〜をつなぐ', 'つなぐ もじ', ['operator_join']),
    // Variables
    command('set-variable', 'variables', 'statement', '$score = 0', '変数を 0 にする', 'へんすう する', [
        'data_setvariableto',
    ]),
    command(
        'change-variable',
        'variables',
        'statement',
        '$score += 1',
        '変数を 1 ずつ変える',
        'へんすう かえる ふやす',
        ['data_changevariableby'],
    ),
    command('variable', 'variables', 'value', '$score', '変数', 'へんすう', ['data_variable']),
    // Lists
    command('list-push', 'lists', 'statement', '$list.push("りんご")', 'リストに追加する', 'りすと ついか', [
        'data_addtolist',
    ]),
    command('list-clear', 'lists', 'statement', '$list.clear', 'リストのすべてを削除する', 'りすと さくじょ', [
        'data_deletealloflist',
    ]),
    command('list-item', 'lists', 'value', '$list[0]', 'リストの 1 番目', 'りすと ばんめ なんばんめ', [
        'data_itemoflist',
    ]),
    command(
        'list-include',
        'lists',
        'value',
        '$list.include?("りんご")',
        'リストに〜が含まれる',
        'りすと ふくまれる',
        ['data_listcontainsitem'],
    ),
    // Music (the extension)
    command(
        'play-drum',
        'music',
        'statement',
        'music.play_drum(drum: 1, beats: 1)',
        'スネアドラムを 1 拍鳴らす',
        'どらむ ならす はく おんがく',
        ['music_playDrumForBeats'],
    ),
    command('rest', 'music', 'statement', 'music.rest(1)', '1 拍休む', 'やすむ はく おんがく', [
        'music_restForBeats',
    ]),
    command(
        'play-note',
        'music',
        'statement',
        'music.play_note(note: 60, beats: 1)',
        'ドの音を 1 拍鳴らす',
        'おんぷ ならす はく おんがく',
        ['music_playNoteForBeats'],
    ),
    // Pen (the extension)
    command('pen-clear', 'pen', 'statement', 'pen.clear', '全部消す', 'ぺん けす ぜんぶ', ['pen_clear']),
    command('pen-down', 'pen', 'statement', 'pen.down', 'ペンを下ろす', 'ぺん おろす', ['pen_penDown']),
];

/**
 * Whether a line of Ruby opens a block, so the next line is one level deeper:
 * `... do`, `... do |i|`, and the lines that start `if`, `unless`, `while`,
 * `until`, `else`, `elsif` or `def`.
 * @param {string} line - The line.
 * @returns {boolean} Whether it opens a block.
 */
const rubyOpensBlock = (line) => {
    const code = line.trim();
    return /(?:^|\s)do(?:\s*\|[^|]*\|)?$/.test(code) || /^(?:if|unless|while|until|else|elsif|def)\b/.test(code);
};

const RUBY_COMMAND_LANGUAGE = defineCommandLanguage({
    id: 'ruby',
    indentUnit: '  ',
    opensBlock: rubyOpensBlock,
    categories: RUBY_COMMAND_CATEGORIES,
    commands: RUBY_COMMANDS,
});

/**
 * The commands the Ruby tab lists. It lists them in a lesson only, as the
 * block palette shows the blocks of the challenge: the commands of its
 * `allowedBlocks`, or all of them when the challenge does not narrow the palette
 * (no `allowedBlocks`, or one without a block, which does not narrow it either).
 * @param {object} lesson - The lesson.
 * @param {boolean} lesson.inLesson - Whether a challenge of a lesson is open.
 * @param {?object} lesson.allowedBlocks - The `allowedBlocks` of the challenge.
 * @returns {?object} The language of the command list, or null when the Ruby tab has no list
 *     (not in a lesson, or no command is of the blocks of the challenge).
 */
const rubyLessonCommandLanguage = ({ inLesson, allowedBlocks }) => {
    if (!inLesson) return null;
    const ids = allowedBlocksToIds(allowedBlocks);
    const language = narrowCommandLanguage(RUBY_COMMAND_LANGUAGE, ids && ids.length > 0 ? ids : null);
    return language.commands.length > 0 ? language : null;
};

export { RUBY_COMMAND_CATEGORIES, RUBY_COMMAND_LANGUAGE, rubyLessonCommandLanguage, rubyOpensBlock };
