// === Smalruby: This file is Smalruby-specific (DNCL language mode for Monaco) ===

// DNCL keywords that increase indentation
const INCREASE_INDENT_KEYWORDS = ['なら', 'ならば', 'そうでなければ', 'そうでなくもし'];

// DNCL keywords that decrease indentation
const DECREASE_INDENT_KEYWORDS = ['を実行する', 'を繰り返す', 'と定義する', 'そうでなければ', 'そうでなくもし'];

// Japanese Unicode ranges
const JA = '\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF';

/**
 * Monaco language configuration for DNCL mode.
 */
export const dnclLanguageConfiguration = {
    wordPattern: new RegExp(`(-?\\d*\\.\\d\\w*)|([a-zA-Z_${JA}][\\w${JA}]*)`),
    indentationRules: {
        // The standard form ends an opener with `:` (and a loop with `繰り返す:`);
        // the DNCL 風の形 has no `:` (Issue #1754).
        increaseIndentPattern: new RegExp(
            `^\\s*(?:もし\\s.+\\s(?:なら|ならば)|そうでなくもし\\s.+\\s(?:なら|ならば)|そうでなければ|.+\\sの間|.+\\sずつ(?:増やし|減らし)ながら|関数\\s.+)(?:繰り返す)?\\s*[:：]?(?:\\s*#.*)?$`,
        ),
        decreaseIndentPattern: new RegExp(
            `^\\s*(?:${DECREASE_INDENT_KEYWORDS.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}|そうでなくもし\\s).*$`,
        ),
    },
    brackets: [
        ['{', '}'],
        ['[', ']'],
        ['(', ')'],
        ['「', '」'],
        ['【', '】'],
    ],
    autoClosingPairs: [
        { open: '{', close: '}' },
        { open: '[', close: ']' },
        { open: '(', close: ')' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
        { open: '「', close: '」' },
        { open: '【', close: '】' },
    ],
    surroundingPairs: [
        { open: '{', close: '}' },
        { open: '[', close: ']' },
        { open: '(', close: ')' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
        { open: '「', close: '」' },
        { open: '【', close: '】' },
    ],
    comments: {
        lineComment: '#',
    },
};

/**
 * Monarch tokenizer for DNCL syntax highlighting.
 */
export const dnclLanguage = {
    defaultToken: '',
    tokenPostfix: '.dncl',

    controlKeywords: [
        'もし',
        'なら',
        'ならば',
        'そうでなければ',
        'そうでなくもし',
        'を実行する',
        'の間',
        'を繰り返す',
        'ずつ増やしながら',
        'ずつ減らしながら',
        // The standard form joins 繰り返す to the loop words and writes `値 を返す` (Issue #2035).
        'の間繰り返す',
        'ずつ増やしながら繰り返す',
        'ずつ減らしながら繰り返す',
        'から',
        'まで',
        'を',
        '関数',
        '返す',
        'を返す',
        'と定義する',
        // `A に 値 を追加する` (Issue #1759).
        'に',
        'を追加する',
    ],

    builtinFunctions: [
        '表示する',
        '含む',
        '要素数',
        '整数',
        '文字列',
        '乱数',
        '四捨五入',
        '切り捨て',
        '切り上げ',
        '絶対値',
        '平方根',
    ],

    // `and` / `or` / `not` of the standard form, `かつ` … of the DNCL 風の形.
    operators: ['and', 'or', 'not', 'かつ', 'または', 'でない'],

    // `不定` is Ruby's `nil` (#3141): a constant like 真 / 偽.
    booleans: ['真', '偽', '不定'],

    symbols: /[=><!~?:&|+\-*/^%％÷≦≧←]+/,

    // The tokenizer returns `@brackets` for these, so Monarch must know each pair.
    // Without 「」 and 【】 here, a stray `【` throws
    // "@brackets token returned but no bracket defined" (Issue #2255).
    brackets: [
        { open: '{', close: '}', token: 'delimiter.curly' },
        { open: '[', close: ']', token: 'delimiter.square' },
        { open: '(', close: ')', token: 'delimiter.parenthesis' },
        { open: '「', close: '」', token: 'delimiter.bracket' },
        { open: '【', close: '】', token: 'delimiter.bracket' },
    ],

    tokenizer: {
        root: [
            // Comments
            [/#.*$/, 'comment'],

            // Japanese bracket strings
            [/「[^」]*」/, 'string'],

            // String literals
            [/"/, { token: 'string.quote', next: '@string' }],

            // Numbers
            [/\d+(\.\d+)?/, 'number'],

            // Input placeholder
            [/【外部からの入力】/, 'keyword'],

            // Identifiers — check against keyword lists
            [
                /[a-zA-Z_\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF][\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]*/,
                {
                    cases: {
                        '@controlKeywords': 'keyword',
                        '@builtinFunctions': 'type.identifier',
                        '@operators': 'keyword.operator',
                        '@booleans': 'constant.language',
                        '@default': 'identifier',
                    },
                },
            ],

            // Operators and symbols
            [/÷/, 'operator'],
            [/\/\//, 'operator'],
            [/≦|≧/, 'operator'],
            [/←/, 'operator'],
            [/@symbols/, 'operator'],

            // Brackets
            [/[{}()[\]【】「」]/, '@brackets'],

            // Whitespace
            [/\s+/, 'white'],
        ],

        string: [
            [/[^"\\]+/, 'string'],
            [/\\./, 'string.escape'],
            [/"/, { token: 'string.quote', next: '@pop' }],
        ],
    },
};
