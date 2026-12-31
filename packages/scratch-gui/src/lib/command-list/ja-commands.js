// === Smalruby: This file is Smalruby-specific (the commands of the Japanese tab in the command list) ===
//
// The commands of the Japanese mode for the command list (#2730), in the
// standard form. The blocks and the built-in functions come from the snippets
// of the editor (DNCL_SNIPPETS), so the written forms are not kept twice; this
// table adds what the list needs: the category, value or statement, and the
// reading in hiragana for the search. The operators, the variables and the
// arrays have no snippet, so their written forms are here.
import { DNCL_SNIPPETS } from '../dncl/dncl-snippets';
import { codeOfLine } from '../dncl/dncl-trailing-comment';
import { BLANK, defineCommandLanguage } from './command-list';

/**
 * The written form of a snippet: a placeholder of a word (`${1:条件}`) or an
 * empty one (`${2}`, `$0`) is a blank, and one of a value (`${1:i}`, `${3:10}`) keeps
 * the value, so a loop reads as an example (`i を 1 から 10 まで`).
 * @param {string} insertText - The snippet in the syntax of Monaco.
 * @returns {string} The written form.
 */
const snippetToCommandText = (insertText) =>
    insertText.replace(/\$(?:\d+|\{\d+(?::([^}]*))?\})/g, (_, value) =>
        value && /^[A-Za-z0-9_]+$/.test(value) ? value : BLANK,
    );

/**
 * A command made from a snippet.
 * @param {string} label - The label of the snippet.
 * @param {object} command - The rest of the command.
 * @returns {object} The command.
 */
const fromSnippet = (label, command) => {
    const snippet = DNCL_SNIPPETS.find((s) => s.label === label);
    if (!snippet) throw new Error(`command-list: no snippet ${label}`);
    return { ...command, text: snippetToCommandText(snippet.insertText) };
};

/**
 * A built-in function made from its snippet (`整数(□)`).
 * @param {string} id - The id.
 * @param {string} name - The function.
 * @param {string} reading - The reading.
 * @returns {object} The command.
 */
const builtin = (id, name, reading) => fromSnippet(name, { id, name, category: 'operators', kind: 'value', reading });

const JA_COMMANDS = [
    // Control
    fromSnippet('もし...ならば', {
        id: 'if',
        name: 'もし',
        category: 'control',
        kind: 'statement',
        reading: 'もし じょうけん ぶんき',
    }),
    fromSnippet('もし...そうでなければ', {
        id: 'if-else',
        name: 'もし〜そうでなければ',
        category: 'control',
        kind: 'statement',
        reading: 'もし そうでなければ じょうけん ぶんき',
    }),
    fromSnippet('もし...そうでなくもし', {
        id: 'if-elsif',
        name: 'もし〜そうでなくもし',
        category: 'control',
        kind: 'statement',
        reading: 'もし そうでなくもし じょうけん ぶんき',
    }),
    fromSnippet('繰り返し（増やす）', {
        id: 'for-up',
        name: '増やしながら繰り返す',
        category: 'control',
        kind: 'statement',
        reading: 'ふやしながら くりかえす ループ かいすう',
    }),
    fromSnippet('繰り返し（減らす）', {
        id: 'for-down',
        name: '減らしながら繰り返す',
        category: 'control',
        kind: 'statement',
        reading: 'へらしながら くりかえす ループ かいすう',
    }),
    fromSnippet('条件の間繰り返す', {
        id: 'while',
        name: '〜の間繰り返す',
        category: 'control',
        kind: 'statement',
        reading: 'あいだ くりかえす ループ じょうけん',
    }),
    // Operators
    { id: 'add', name: '足す', category: 'operators', kind: 'value', text: '□ + □', reading: 'たす たしざん' },
    { id: 'subtract', name: '引く', category: 'operators', kind: 'value', text: '□ - □', reading: 'ひく ひきざん' },
    {
        id: 'multiply',
        name: 'かける',
        category: 'operators',
        kind: 'value',
        text: '□ * □',
        reading: 'かける かけざん',
    },
    { id: 'divide', name: '割る', category: 'operators', kind: 'value', text: '□ / □', reading: 'わる わりざん' },
    {
        id: 'quotient',
        name: '商（整数）',
        category: 'operators',
        kind: 'value',
        text: '□ ÷ □',
        reading: 'しょう わる せいすう',
    },
    { id: 'remainder', name: '余り', category: 'operators', kind: 'value', text: '□ ％ □', reading: 'あまり わる' },
    {
        id: 'equal',
        name: '等しい',
        category: 'operators',
        kind: 'value',
        text: '□ == □',
        reading: 'ひとしい おなじ くらべる',
    },
    {
        id: 'not-equal',
        name: '等しくない',
        category: 'operators',
        kind: 'value',
        text: '□ != □',
        reading: 'ひとしくない ちがう くらべる',
    },
    {
        id: 'greater',
        name: 'より大きい',
        category: 'operators',
        kind: 'value',
        text: '□ > □',
        reading: 'おおきい くらべる',
    },
    {
        id: 'less',
        name: 'より小さい',
        category: 'operators',
        kind: 'value',
        text: '□ < □',
        reading: 'ちいさい くらべる',
    },
    {
        id: 'greater-or-equal',
        name: '以上',
        category: 'operators',
        kind: 'value',
        text: '□ >= □',
        reading: 'いじょう くらべる',
    },
    {
        id: 'less-or-equal',
        name: '以下',
        category: 'operators',
        kind: 'value',
        text: '□ <= □',
        reading: 'いか くらべる',
    },
    // The standard form writes the logic as `and` / `or` / `not` (docs/dncl/design.md).
    { id: 'and', name: 'かつ', category: 'operators', kind: 'value', text: '□ and □', reading: 'かつ ろんり' },
    { id: 'or', name: 'または', category: 'operators', kind: 'value', text: '□ or □', reading: 'または ろんり' },
    {
        id: 'not',
        name: 'でない',
        category: 'operators',
        kind: 'value',
        text: 'not □',
        reading: 'でない ひてい ろんり',
    },
    builtin('random', '乱数', 'らんすう らんだむ'),
    builtin('integer', '整数', 'せいすう'),
    builtin('string', '文字列', 'もじれつ'),
    builtin('round', '四捨五入', 'ししゃごにゅう'),
    builtin('floor', '切り捨て', 'きりすて'),
    builtin('ceil', '切り上げ', 'きりあげ'),
    builtin('abs', '絶対値', 'ぜったいち'),
    builtin('sqrt', '平方根', 'へいほうこん るーと'),
    builtin('includes', '含む', 'ふくむ もじれつ'),
    // Variables
    {
        id: 'assign',
        name: '代入する',
        category: 'variables',
        kind: 'statement',
        text: '□ = □',
        reading: 'だいにゅう へんすう',
    },
    {
        id: 'increase',
        name: '増やす',
        category: 'variables',
        kind: 'statement',
        text: '□ += 1',
        reading: 'ふやす へんすう',
    },
    // Lists
    {
        id: 'make-array',
        name: '配列を作る',
        category: 'lists',
        kind: 'statement',
        text: '□ = [1, 2, 3]',
        reading: 'はいれつ りすと つくる',
    },
    fromSnippet('を追加する', {
        id: 'push',
        name: '要素を追加する',
        category: 'lists',
        kind: 'statement',
        reading: 'ついか はいれつ',
    }),
    {
        id: 'element',
        name: '要素',
        category: 'lists',
        kind: 'value',
        text: '□[□]',
        reading: 'ようそ そえじ はいれつ',
    },
    {
        id: 'assign-element',
        name: '要素に代入する',
        category: 'lists',
        kind: 'statement',
        text: '□[□] = □',
        reading: 'ようそ だいにゅう はいれつ',
    },
    { ...builtin('length', '要素数', 'ようそすう ながさ はいれつ'), category: 'lists' },
    // Functions
    fromSnippet('関数定義', {
        id: 'function',
        name: '関数を作る',
        category: 'functions',
        kind: 'statement',
        reading: 'かんすう ていぎ つくる',
    }),
    fromSnippet('を返す', {
        id: 'return',
        name: '値を返す',
        category: 'functions',
        kind: 'statement',
        reading: 'かえす もどりち',
    }),
    // Display and input (the console)
    fromSnippet('表示する', {
        id: 'display',
        name: '表示する',
        category: 'console',
        kind: 'statement',
        reading: 'ひょうじ',
    }),
    {
        id: 'input-integer',
        name: '整数を入力',
        category: 'console',
        kind: 'value',
        text: '【整数を入力】',
        reading: 'にゅうりょく せいすう',
    },
    {
        id: 'input-string',
        name: '文字列を入力',
        category: 'console',
        kind: 'value',
        text: '【文字列を入力】',
        reading: 'にゅうりょく もじれつ',
    },
    {
        id: 'input-external',
        name: '外部からの入力',
        category: 'console',
        kind: 'value',
        text: '【外部からの入力】',
        reading: 'にゅうりょく がいぶ',
    },
    // The tables of the console (2-dimensional arrays, issue #3676)
    {
        id: 'make-table',
        name: '表を作る',
        category: 'console',
        kind: 'statement',
        text: '□ = [[0, 0, 0]]',
        reading: 'ひょう つくる にじげん はいれつ',
    },
    {
        id: 'table-element',
        name: '表の要素',
        category: 'console',
        kind: 'value',
        text: '□[□,□]',
        reading: 'ひょう ようそ そえじ にじげん はいれつ',
    },
    {
        id: 'assign-table-element',
        name: '表の要素を変える',
        category: 'console',
        kind: 'statement',
        text: '□[□,□] = □',
        reading: 'ひょう ようそ かえる だいにゅう にじげん はいれつ',
    },
    // The charts of the console (issue #3694)
    fromSnippet('度数分布を表示する', {
        id: 'histogram',
        name: '度数分布を表示する',
        category: 'console',
        kind: 'statement',
        reading: 'どすうぶんぷ ひすとぐらむ ぐらふ かいきゅう',
    }),
    fromSnippet('折れ線グラフを表示する', {
        id: 'line-chart',
        name: '折れ線グラフを表示する',
        category: 'console',
        kind: 'statement',
        reading: 'おれせんぐらふ ぐらふ',
    }),
    fromSnippet('棒グラフを表示する', {
        id: 'bar-chart',
        name: '棒グラフを表示する',
        category: 'console',
        kind: 'statement',
        reading: 'ぼうぐらふ ぐらふ',
    }),
];

/**
 * A koshien command of the list (docs/dncl/koshien.md, 「命令の一覧」).
 * @param {string} id - The id, after `koshien-`.
 * @param {string} kind - `value` or `statement`.
 * @param {string} text - The written form.
 * @param {string} reading - The reading in hiragana.
 * @returns {object} The command.
 */
const koshienCommand = (id, kind, text, reading) => ({
    id: `koshien-${id}`,
    name: text.replace(/^.+ = /, '').replace(/\(.*$/, ''),
    category: 'koshien',
    kind,
    text,
    reading: `こうしえん ${reading}`,
});

/**
 * The commands of the koshien extension, which the Japanese mode writes (#2716). A command that
 * puts its result into a list is written as an assignment to the list.
 */
const KOSHIEN_COMMANDS = [
    koshienCommand('connect-game', 'statement', 'ゲームに接続する("player1")', 'げーむに せつぞく'),
    koshienCommand('get-map-area', 'statement', 'マップ情報を取得する(□)', 'まっぷじょうほう しゅとく'),
    koshienCommand('map', 'value', 'マップ情報(□)', 'まっぷじょうほう'),
    koshienCommand('map-all', 'value', 'すべてのマップ情報()', 'すべての まっぷじょうほう'),
    koshienCommand('map-from', 'value', '保存したマップ情報(□, □)', 'ほぞんした まっぷじょうほう'),
    koshienCommand('move-to', 'statement', '移動する(□)', 'いどう'),
    koshienCommand('calc-goal-route', 'statement', '経路 = ゴールまでの最短経路()', 'けいろ ごーる さいたんけいろ'),
    koshienCommand('calc-route', 'statement', '経路 = 最短経路(□, □, □)', 'けいろ さいたんけいろ'),
    koshienCommand('set-dynamite', 'statement', 'ダイナマイトを置く(□)', 'だいなまいと おく'),
    koshienCommand('set-bomb', 'statement', '爆弾を置く(□)', 'ばくだん おく'),
    koshienCommand(
        'locate-objects',
        'statement',
        'アイテムの一覧 = 範囲内の地形・アイテム(□, □, □)',
        'はんいない ちけい あいてむ いちらん さがす',
    ),
    koshienCommand('player', 'value', '自分の座標()', 'じぶん ざひょう ぷれいやー'),
    koshienCommand('goal', 'value', 'ゴールの座標()', 'ごーる ざひょう'),
    koshienCommand('other-player', 'value', '相手の座標()', 'あいて ざひょう'),
    koshienCommand('enemy', 'value', '妨害キャラクターの座標()', 'ぼうがい きゃらくたー ざひょう'),
    koshienCommand('turn-over', 'statement', 'ターンを終了する()', 'たーん しゅうりょう'),
    koshienCommand('set-message', 'statement', 'メッセージを出す(□)', 'めっせーじ だす'),
    koshienCommand('position', 'value', '座標(□, □)', 'ざひょう つくる'),
    koshienCommand('position-of-x', 'value', 'X座標(□)', 'えっくす ざひょう'),
    koshienCommand('position-of-y', 'value', 'Y座標(□)', 'わい ざひょう'),
    koshienCommand('object', 'value', '地形・アイテム(□)', 'ちけい あいてむ'),
];

/**
 * The Japanese tab: the inside of a block is 4 spaces deeper, and a line that
 * ends with a colon (`もし … ならば:`, also a full-width one, and before a
 * `# comment`) opens a block.
 * @param {object} [extensions] - The extensions the Japanese mode writes that are loaded.
 * @param {boolean} [extensions.koshien] - Whether the koshien extension is loaded: its commands
 *     are listed only then, as the palette shows its blocks only then.
 * @returns {object} The language.
 */
const japaneseCommandLanguage = ({ koshien = false } = {}) =>
    defineCommandLanguage({
        id: 'ja',
        indentUnit: '    ',
        opensBlock: (line) => /[:：]$/.test(codeOfLine(line)),
        commands: koshien ? [...JA_COMMANDS, ...KOSHIEN_COMMANDS] : JA_COMMANDS,
    });

/** The Japanese tab without an extension. */
const JA_COMMAND_LANGUAGE = japaneseCommandLanguage();

/** The Japanese tab with the koshien extension. */
const JA_KOSHIEN_COMMAND_LANGUAGE = japaneseCommandLanguage({ koshien: true });

export { JA_COMMAND_LANGUAGE, JA_KOSHIEN_COMMAND_LANGUAGE, japaneseCommandLanguage, snippetToCommandText };
