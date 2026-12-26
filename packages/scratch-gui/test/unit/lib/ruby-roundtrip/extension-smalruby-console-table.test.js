// === Smalruby: This file is Smalruby-specific (console blocks ⇔ Ruby table) ===
/**
 * The console blocks ⇔ Ruby, as a table (block notation: test/unit/helpers/block-notation.js).
 * In a work with the console extension, Ruby's own `puts` / `gets` are the console blocks (issue
 * #2378). Without it, `puts` stays "say" and `gets` "ask and wait", and `console.puts` /
 * `console.gets` are the Ruby of the console blocks (docs/dncl/design.md, chapter 5).
 */
import { defineBlockRubyTable } from '../../helpers/block-ruby-table';

defineBlockRubyTable('Console blocks ⇔ Ruby (without the console extension)', [
    { blocks: 'smalrubyConsole_print(TEXT: "こんにちは")', ruby: 'console.puts("こんにちは")' },
    { blocks: 'smalrubyConsole_print(TEXT: @x)', ruby: 'console.puts(@x)' },
    {
        name: 'a number stays a number in the Ruby',
        blocks: 'smalrubyConsole_print(TEXT: "3") #"@ruby:argument:1:type:Integer"',
        ruby: 'console.puts(3)',
    },
    {
        blocks: 'smalrubyConsole_print(TEXT: "1.5") #"@ruby:argument:1:type:Float"',
        ruby: 'console.puts(1.5)',
    },
    {
        blocks: 'data_setvariableto(VARIABLE = @x, VALUE: smalrubyConsole_input)',
        ruby: '@x = console.gets',
    },
    {
        blocks: 'smalrubyConsole_print(TEXT: operator_join(STRING1: "答えは", STRING2: smalrubyConsole_input))',
        ruby: 'console.puts("答えは" + console.gets)',
    },
    {
        name: 'the integer of the input is one block (#2612)',
        blocks: 'data_setvariableto(VARIABLE = @x, VALUE: smalrubyConsole_inputInteger)',
        ruby: '@x = console.gets.to_i',
    },
    {
        blocks: 'smalrubyConsole_print(TEXT: operator_add(NUM1: smalrubyConsole_inputInteger, NUM2: 1))',
        ruby: 'console.puts(console.gets.to_i + 1)',
    },
    {
        name: 'to_i of another value is still the floor',
        blocks: 'data_setvariableto(VARIABLE = @x, VALUE: operator_mathop(OPERATOR = "floor", NUM: @y) #"@ruby:method:to_i")',
        ruby: '@x = @y.to_i',
    },
    {
        name: "Ruby's puts is still say",
        blocks: 'looks_sayforsecs(MESSAGE: @x, SECS: 1) #"@ruby:method:puts"',
        ruby: 'puts(@x)',
    },
    // The table blocks (#3675): one list read as rows; Ruby writes it as an array of arrays.
    {
        name: 'make a table of 3 columns',
        blocks: 'smalrubyConsole_makeTable(LIST: smalrubyConsole_menu_lists(lists = "点数"), COLUMNS: 3)',
        ruby: '@点数 = [[0, 0, 0]]',
    },
    {
        name: 'make a table of a number of columns of a block',
        blocks: `smalrubyConsole_makeTable(LIST: smalrubyConsole_menu_lists(lists = "点数"), COLUMNS: data_variable(VARIABLE = @n))
smalrubyConsole_print(TEXT: smalrubyConsole_tableItem(LIST: smalrubyConsole_menu_lists(lists = "点数"), ROW: 1, COLUMN: 2))`,
        ruby: `
@点数 = [Array.new(@n, 0)]
console.puts(@点数[0][1])`,
    },
    {
        name: 'read row 2 column 3 (Ruby counts from 0)',
        blocks: `smalrubyConsole_makeTable(LIST: smalrubyConsole_menu_lists(lists = "点数"), COLUMNS: 3)
smalrubyConsole_print(TEXT: smalrubyConsole_tableItem(LIST: smalrubyConsole_menu_lists(lists = "点数"), ROW: 2, COLUMN: 3))`,
        ruby: `
@点数 = [[0, 0, 0]]
console.puts(@点数[1][2])`,
    },
    {
        name: 'set an item of a table',
        blocks: `smalrubyConsole_makeTable(LIST: smalrubyConsole_menu_lists(lists = "点数"), COLUMNS: 2)
smalrubyConsole_setTableItem(LIST: smalrubyConsole_menu_lists(lists = "点数"), ROW: 1, COLUMN: 2, VALUE: "5")`,
        ruby: `
@点数 = [[0, 0]]
@点数[0][1] = 5`,
    },
    {
        name: 'the number of columns is the length of a row',
        blocks: `smalrubyConsole_makeTable(LIST: smalrubyConsole_menu_lists(lists = "点数"), COLUMNS: 2)
smalrubyConsole_print(TEXT: smalrubyConsole_tableColumns(LIST: smalrubyConsole_menu_lists(lists = "点数")))`,
        ruby: `
@点数 = [[0, 0]]
console.puts(@点数[0].length)`,
    },
    {
        name: 'the row and the column of variables',
        blocks: `smalrubyConsole_makeTable(LIST: smalrubyConsole_menu_lists(lists = "点数"), COLUMNS: 2)
smalrubyConsole_setTableItem(LIST: smalrubyConsole_menu_lists(lists = "点数"), ROW: data_variable(VARIABLE = @i), COLUMN: data_variable(VARIABLE = @j), VALUE: "5")`,
        ruby: `
@点数 = [[0, 0]]
@点数[@i - 1][@j - 1] = 5`,
    },
    {
        name: 'many columns are written with Array.new',
        blocks: 'smalrubyConsole_makeTable(LIST: smalrubyConsole_menu_lists(lists = "点数"), COLUMNS: 11)',
        ruby: '@点数 = [Array.new(11, 0)]',
    },
    {
        name: 'a table list beside a variable of the same name',
        blocks: `data_setvariableto(VARIABLE = @点数, VALUE: "1")
smalrubyConsole_makeTable(LIST: smalrubyConsole_menu_lists(lists = "点数"), COLUMNS: 2)
data_addtolist(LIST = @点数, ITEM: "0")
smalrubyConsole_print(TEXT: smalrubyConsole_tableItem(LIST: smalrubyConsole_menu_lists(lists = "点数"), ROW: 1, COLUMN: 2))`,
        ruby: `
@点数 = 1
@_点数_list_ = [[0, 0]]
@_点数_list_.push(0)
console.puts(@_点数_list_[0][1])`,
    },
    {
        name: 'a list that is not a table keeps the letter of an item',
        blocks: `data_deletealloflist(LIST = @a) #"@ruby:array:literal:1"
data_addtolist(LIST = @a, ITEM: "abc") #"@ruby:array:literal:element"
smalrubyConsole_print(TEXT: operator_letter_of(STRING: data_itemoflist(LIST = @a, INDEX: operator_add(NUM1: 0, NUM2: 1) #"@ruby:array:index"), LETTER: 2))`,
        ruby: `
@a = ["abc"]
console.puts(@a[0][1])`,
    },
]);

const withConsole = { consoleLoaded: true };

defineBlockRubyTable(
    'Console blocks ⇔ Ruby (with the console extension, #2378)',
    [
        {
            blocks: 'smalrubyConsole_print(TEXT: "こんにちは")',
            ruby: 'puts("こんにちは")',
            ja: '表示する("こんにちは")',
        },
        { blocks: 'smalrubyConsole_print(TEXT: @x)', ruby: 'puts(@x)', ja: '表示する(x)' },
        {
            name: 'a number stays a number in the Ruby',
            blocks: 'smalrubyConsole_print(TEXT: "3") #"@ruby:argument:1:type:Integer"',
            ruby: 'puts(3)',
            ja: '表示する(3)',
        },
        { blocks: 'smalrubyConsole_print(TEXT: "1.5") #"@ruby:argument:1:type:Float"', ruby: 'puts(1.5)' },
        {
            blocks: 'data_setvariableto(VARIABLE = @x, VALUE: smalrubyConsole_input)',
            ruby: '@x = gets',
            ja: 'x = 【外部からの入力】',
        },
        {
            blocks: 'data_setvariableto(VARIABLE = @x, VALUE: smalrubyConsole_inputInteger)',
            ruby: '@x = gets.to_i',
            ja: 'x = 【整数を入力】',
        },
        {
            blocks: 'smalrubyConsole_print(TEXT: operator_join(STRING1: "答えは", STRING2: smalrubyConsole_input))',
            ruby: 'puts("答えは" + gets)',
        },
        {
            name: 'console.puts is still read',
            blocks: 'smalrubyConsole_print(TEXT: @x)',
            ruby: 'console.puts(@x)',
            only: 'toBlocks',
        },
        {
            name: 'console.gets is still read',
            blocks: 'data_setvariableto(VARIABLE = @x, VALUE: smalrubyConsole_inputInteger)',
            ruby: '@x = console.gets.to_i',
            only: 'toBlocks',
        },
        {
            name: 'puts with some values shows a line for each',
            blocks: `
                smalrubyConsole_print(TEXT: "a")
                smalrubyConsole_print(TEXT: @x)
            `,
            ruby: 'puts("a", @x)',
            only: 'toBlocks',
        },
        {
            name: 'puts of a symbol is not the say block',
            blocks: 'smalrubyConsole_print(TEXT: "a")',
            ruby: 'puts(:a)',
            only: 'toBlocks',
        },
        {
            name: 'the say block that was puts is written as say, so that it does not become the console',
            blocks: 'looks_sayforsecs(MESSAGE: @x, SECS: 1) #"@ruby:method:puts"',
            ruby: 'say(@x, 1)',
            only: 'toRuby',
        },
        {
            name: 'print and p stay say',
            blocks: `
                looks_sayforsecs(MESSAGE: @x, SECS: 1) #"@ruby:method:print"
                looks_sayforsecs(MESSAGE: @x, SECS: 1) #"@ruby:method:p"
            `,
            ruby: `
                print(@x)
                p(@x)
            `,
        },
        {
            name: 'the ask block that was gets is written as ask and answer',
            blocks: `
                sensing_askandwait(QUESTION: "") #"@ruby:method:gets"
                data_setvariableto(VARIABLE = @x, VALUE: sensing_answer #"@ruby:method:gets")
            `,
            ruby: `
                ask("")
                @x = answer
            `,
            only: 'toRuby',
        },
    ],
    withConsole,
);

defineBlockRubyTable(
    'Console blocks ⇔ Ruby on the stage (with the console extension, #2378)',
    [
        { blocks: 'smalrubyConsole_print(TEXT: "a")', ruby: 'puts("a")' },
        { blocks: 'smalrubyConsole_print(TEXT: smalrubyConsole_input)', ruby: 'puts(gets)' },
    ],
    { ...withConsole, stage: true },
);
