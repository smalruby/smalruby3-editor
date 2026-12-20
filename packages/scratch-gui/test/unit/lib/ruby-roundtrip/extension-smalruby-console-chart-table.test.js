// === Smalruby: This file is Smalruby-specific (console chart blocks ⇔ Ruby ⇔ Japanese table) ===
/**
 * The chart blocks of the console ⇔ Ruby ⇔ the Japanese mode, as a table (issue #3694). The
 * blocks name the list (a menu of the list names), and the Ruby passes the list itself.
 */
import { defineBlockRubyTable } from '../../helpers/block-ruby-table';

defineBlockRubyTable('Console chart blocks ⇔ Ruby', [
    {
        name: 'the frequency distribution of a list',
        blocks: `data_addtolist(LIST = @kekka, ITEM: "2")
            smalrubyConsole_histogram(LIST_NAME = "kekka", WIDTH: 1)`,
        ruby: `
            @kekka.push(2)
            console.histogram(@kekka, 1)
        `,
    },
    {
        name: 'the class width can be a value block',
        blocks: `data_addtolist(LIST = @kekka, ITEM: "2")
            smalrubyConsole_histogram(LIST_NAME = "kekka", WIDTH: @w)`,
        ruby: `
            @kekka.push(2)
            console.histogram(@kekka, @w)
        `,
    },
    {
        name: 'the line chart of a list',
        blocks: `data_addtolist(LIST = @kekka, ITEM: "2")
            smalrubyConsole_chart(LIST_NAME = "kekka", CHART = "line")`,
        ruby: `
            @kekka.push(2)
            console.line_chart(@kekka)
        `,
    },
    {
        name: 'the bar chart of a list',
        blocks: `data_addtolist(LIST = @kekka, ITEM: "2")
            smalrubyConsole_chart(LIST_NAME = "kekka", CHART = "bar")`,
        ruby: `
            @kekka.push(2)
            console.bar_chart(@kekka)
        `,
    },
    {
        name: 'a list of the stage',
        blocks: `data_addtolist(LIST = $kekka, ITEM: "2")
            smalrubyConsole_chart(LIST_NAME = "kekka", CHART = "line")`,
        ruby: `
            $kekka.push(2)
            console.line_chart($kekka)
        `,
    },
    {
        // The blank item of the list menu (no list yet): `[]`, which turns back into the same block.
        name: 'no list chosen',
        ja: `
            度数分布を表示する([], 1)
            棒グラフを表示する([])
        `,
        blocks: `smalrubyConsole_histogram(LIST_NAME = " ", WIDTH: 1)
            smalrubyConsole_chart(LIST_NAME = " ", CHART = "bar")`,
        ruby: `
            console.histogram([], 1)
            console.bar_chart([])
        `,
    },
    {
        name: 'the Japanese mode: the frequency distribution and the charts of an array',
        ja: `
            Kekka に 2 を追加する
            度数分布を表示する(Kekka, 1)
            折れ線グラフを表示する(Kekka)
            棒グラフを表示する(Kekka)
        `,
        blocks: `data_addtolist(LIST = @_array_Kekka_, ITEM: "2")
            smalrubyConsole_histogram(LIST_NAME = "_array_Kekka_", WIDTH: 1)
            smalrubyConsole_chart(LIST_NAME = "_array_Kekka_", CHART = "line")
            smalrubyConsole_chart(LIST_NAME = "_array_Kekka_", CHART = "bar")`,
        ruby: `
            @_array_Kekka_.push(2)
            console.histogram(@_array_Kekka_, 1)
            console.line_chart(@_array_Kekka_)
            console.bar_chart(@_array_Kekka_)
        `,
    },
]);
