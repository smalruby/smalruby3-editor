// === Smalruby: This file is Smalruby-specific (DNCL completion snippets) ===

/**
 * DNCL snippet definitions: the completion of the editor
 * (containers/ruby-tab/dncl-snippets.js) and the command list
 * (lib/command-list/ja-commands.js) both use them, so they live in src/lib.
 * Each snippet has a label (trigger text), insertText (with tab stops),
 * and documentation.
 *
 * The insertText uses Monaco snippet syntax ($1, $2, etc.) which
 * looks like template literal expressions but is intentional.
 */
/* eslint-disable no-template-curly-in-string */
const DNCL_SNIPPETS = [
    // Blocks go in the standard form: a `:` at the end of the opener and the
    // inside indented 4 spaces, with no closer line (Issue #2035).
    {
        label: 'もし...ならば',
        insertText: 'もし ${1:条件} ならば:\n    ${2}',
        documentation: '条件分岐（if）',
    },
    {
        label: 'もし...そうでなければ',
        insertText: 'もし ${1:条件} ならば:\n    ${2}\nそうでなければ:\n    ${3}',
        documentation: '条件分岐（if-else）',
    },
    {
        label: 'もし...そうでなくもし',
        insertText:
            'もし ${1:条件} ならば:\n    ${2}\nそうでなくもし ${3:条件} ならば:\n    ${4}\nそうでなければ:\n    ${5}',
        documentation: '条件分岐（if-elsif-else）',
    },
    {
        label: '繰り返し（増やす）',
        insertText: '${1:i} を ${2:1} から ${3:10} まで ${4:1} ずつ増やしながら繰り返す:\n    ${5}',
        documentation: '順次繰り返し（for ループ・昇順）',
    },
    {
        label: '繰り返し（減らす）',
        insertText: '${1:i} を ${2:10} から ${3:0} まで ${4:1} ずつ減らしながら繰り返す:\n    ${5}',
        documentation: '順次繰り返し（for ループ・降順）',
    },
    {
        label: '条件の間繰り返す',
        insertText: '${1:条件} の間繰り返す:\n    ${2}',
        documentation: '条件繰り返し（while ループ）',
    },
    {
        label: '関数定義',
        insertText: '関数 ${1:名前}(${2:引数}):\n    ${3}',
        documentation: '関数を定義する',
    },
    {
        label: 'を返す',
        insertText: '${1:値} を返す',
        documentation: '関数の値を返す（return）',
    },
    {
        label: 'を追加する',
        insertText: '${1:配列名} に ${2:値} を追加する',
        documentation: '配列の最後に要素を追加する（push）',
    },
    {
        label: '表示する',
        insertText: '表示する(${1})',
        documentation: '値を表示する',
    },
    {
        label: '【外部からの入力】',
        insertText: '${1:変数} = 【外部からの入力】',
        documentation: '外部からの入力を受け取る',
    },
    {
        label: '度数分布を表示する',
        insertText: '度数分布を表示する(${1:配列名}, ${2:1})',
        documentation: '配列の値の度数分布（ヒストグラム）をコンソールに描く。2 つめは階級の幅',
    },
    {
        label: '折れ線グラフを表示する',
        insertText: '折れ線グラフを表示する(${1:配列名})',
        documentation: '配列の値を順に結んだ折れ線グラフをコンソールに描く',
    },
    {
        label: '棒グラフを表示する',
        insertText: '棒グラフを表示する(${1:配列名})',
        documentation: '配列の値を順に並べた棒グラフをコンソールに描く',
    },
    {
        label: '2 次元配列の要素',
        insertText: '${1:表の名前}[${2:0},${3:0}]',
        documentation: '表（2 次元配列）の要素。Data[0,0] は 0 行 0 列。先に Data = [[0, 0, 0]] で表を作る',
    },
    {
        label: '要素数',
        insertText: '要素数(${1:配列名})',
        documentation: '配列の要素数を取得する',
    },
    {
        label: '整数',
        insertText: '整数(${1:値})',
        documentation: '整数に変換する（小さいほうの整数にする。整数(-3.5) は -4）',
    },
    {
        label: '文字列',
        insertText: '文字列(${1:値})',
        documentation: '文字列に変換する',
    },
    {
        label: '乱数',
        insertText: '乱数(${1:範囲})',
        documentation: '乱数を生成する',
    },
    {
        label: '四捨五入',
        insertText: '四捨五入(${1:値})',
        documentation: '四捨五入する（ちょうど半分は大きいほうへ。四捨五入(-2.5) は -2）',
    },
    {
        label: '切り捨て',
        insertText: '切り捨て(${1:値})',
        documentation: '小さいほうの整数にする（切り捨て(-2.5) は -3）',
    },
    {
        label: '切り上げ',
        insertText: '切り上げ(${1:値})',
        documentation: '大きいほうの整数にする（切り上げ(-2.5) は -2）',
    },
    {
        label: '絶対値',
        insertText: '絶対値(${1:値})',
        documentation: '絶対値を求める',
    },
    {
        label: '平方根',
        insertText: '平方根(${1:値})',
        documentation: '平方根を求める',
    },
    {
        label: '含む',
        insertText: '含む(${1:文字列}, ${2:検索文字列})',
        documentation: '文字列に検索文字列が含まれるか判定する',
    },
];
/* eslint-enable no-template-curly-in-string */

export { DNCL_SNIPPETS };
