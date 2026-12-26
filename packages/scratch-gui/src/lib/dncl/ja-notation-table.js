// === Smalruby: This file is Smalruby-specific (the Smalruby table of ja-notation) ===
//
// What the names and functions of the Japanese mode become in Smalruby's Ruby,
// given to the ja-notation library (packages/ja-notation/, MIT), which has no
// rule of its own. `dnclToRuby` (./dncl-to-ruby.js) converts the Japanese of the
// editor with it (J3 of docs/ruby-editor/converter-roadmap.md).
import { RUBY_LITERALS } from './dncl-keywords';
import { scriptEndsAtEndlessLoop } from './koshien-connect-game';
import {
    KOSHIEN_FUNCTIONS,
    KOSHIEN_RUBY_BLOCK_CALLS,
    KOSHIEN_RUBY_CALLS,
    KOSHIEN_RUBY_KEYWORD_CALLS,
} from './koshien-ja-notation';

/**
 * The Ruby name of a variable: a Scratch variable of the sprite (`@name`). A
 * name that starts with an uppercase letter is told apart, as a list when it is
 * used as an array (`@_array_Data_`) and as a variable otherwise (`@_var_A_`).
 * @param {string} name - The Japanese name.
 * @param {{array: boolean}} info - Whether the program uses it as an array.
 * @returns {string} The Ruby name.
 */
const variable = (name, { array }) => {
    if (/^[A-Z]/.test(name)) return array ? `@_array_${name}_` : `@_var_${name}_`;
    return `@${name}`;
};

/**
 * A built-in that becomes a method of its one argument (`整数(x)` → `x.to_i`).
 * @param {string} method - The method.
 * @returns {object} The table entry.
 */
const methodOfArgument = (method) => ({
    build: (args, ruby) => (args.length === 1 ? ruby.send(args[0], method) : null),
});

/**
 * The console of the console extension (`console.puts` / `console.gets`), where
 * the Japanese mode shows and inputs (docs/dncl/design.md, chapter 5).
 * @param {object} ruby - The helpers of ja-notation.
 * @returns {object} The receiver `console`.
 */
const consoleReceiver = (ruby) => ruby.send(null, 'console', null);

/**
 * A chart of the console (`console.line_chart(@a)`, issue #3694): its first argument is the
 * array the chart draws, and it takes the given number of arguments.
 * @param {string} method - The method of the console.
 * @param {number} count - How many arguments.
 * @returns {object} The table entry.
 */
const consoleChart = (method, count) => ({
    build: (args, ruby) => (args.length === count ? ruby.send(consoleReceiver(ruby), method, args) : null),
    arrayArgument: true,
});

/** The charts of the console: the Japanese name of each method. */
const CONSOLE_CHARTS = {
    histogram: '度数分布を表示する',
    line_chart: '折れ線グラフを表示する',
    bar_chart: '棒グラフを表示する',
};

/**
 * No receiver: Ruby's own `puts` / `gets`, which are the console in a work with the console
 * extension (issue #2378).
 * @returns {null} No receiver.
 */
const noReceiver = () => null;

/**
 * The function table.
 *
 * `表示する` prints a line in the console. With more than one argument it
 * prints them joined in one line: each argument that is not a string literal
 * is made a string (`.to_s`), so the `+` is a join of strings, not an addition.
 * @param {function(object): ?object} receiverOf - Makes the receiver of `puts` (`consoleReceiver`,
 *   or `noReceiver` for Ruby's own `puts`).
 * @returns {object} The table.
 */
const functionsFor = (receiverOf) => ({
    表示する: {
        build: (args, ruby) => {
            if (args.length <= 1) return ruby.send(receiverOf(ruby), 'puts', args);
            const terms = args.map((arg) => (ruby.isString(arg) ? arg : ruby.send(arg, 'to_s')));
            const joined = terms.slice(1).reduce((left, term) => ruby.send(left, '+', [term]), terms[0]);
            return ruby.send(receiverOf(ruby), 'puts', [joined]);
        },
    },
    含む: {
        build: (args, ruby) => (args.length === 2 ? ruby.send(args[0], 'include?', [args[1]]) : null),
    },
    要素数: { ...methodOfArgument('length'), arrayArgument: true },
    // The integer quotient (`a ÷ b`) is an integer already, so `整数(a ÷ b)` is
    // the quotient itself, as the current conversion writes it.
    整数: {
        build: (args, ruby) => {
            if (args.length !== 1) return null;
            const [arg] = args;
            const isQuotient =
                arg.type === 'CallNode' && arg.name === 'to_i' && arg.receiver && arg.receiver.name === '/';
            return isQuotient ? arg : ruby.send(arg, 'to_i');
        },
    },
    文字列: methodOfArgument('to_s'),
    乱数: { build: (args, ruby) => ruby.send(null, 'rand', args) },
    四捨五入: methodOfArgument('round'),
    切り捨て: methodOfArgument('floor'),
    切り上げ: methodOfArgument('ceil'),
    絶対値: methodOfArgument('abs'),
    平方根: {
        build: (args, ruby) => (args.length === 1 ? ruby.send(ruby.constant('Math'), 'sqrt', args) : null),
    },
    [CONSOLE_CHARTS.histogram]: consoleChart('histogram', 2),
    [CONSOLE_CHARTS.line_chart]: consoleChart('line_chart', 1),
    [CONSOLE_CHARTS.bar_chart]: consoleChart('bar_chart', 1),
});

/**
 * An input: the answer typed in the console (`console.gets`), made an integer
 * for `【整数を入力】`.
 * @param {function(object): ?object} receiverOf - Makes the receiver of `gets`, as in `functionsFor`.
 * @returns {function(string, object): {before: Array<object>, value: object}} The Ruby of a kind of
 *   input (`external`, `integer` or `string`), made with the helpers of ja-notation.
 */
const inputFor = (receiverOf) => (kind, ruby) => {
    const gets = ruby.send(receiverOf(ruby), 'gets', null);
    return { before: [], value: kind === 'integer' ? ruby.send(gets, 'to_i') : gets };
};

const jaNotationFor = (receiverOf) => ({
    variable,
    // The koshien commands are not built-ins of the Japanese mode (DNCL_BUILTIN_NAMES).
    functions: { ...functionsFor(receiverOf), ...KOSHIEN_FUNCTIONS },
    input: inputFor(receiverOf),
    passthrough: RUBY_LITERALS,
    scriptEndsAtEndlessLoop,
});

/** The options of ja-notation for Smalruby. */
const SMALRUBY_JA_NOTATION = jaNotationFor(consoleReceiver);

/** The same with Ruby's own `puts` / `gets`, for a work with the console extension (issue #2378). */
const SMALRUBY_JA_NOTATION_BARE_CONSOLE = jaNotationFor(noReceiver);

// --- Ruby → Japanese (J4): the same table read the other way ---

/**
 * The Japanese name of a Scratch variable of the sprite: `@_array_Data_` and
 * `@_var_A_` are `Data` and `A`, `@x` is `x`.
 * @param {string} name - The Ruby name.
 * @returns {?string} The Japanese name.
 */
const rubyVariable = (name) => {
    const m = name.match(/^@_(?:array|var)_(.+)_$/) || name.match(/^@(.+)$/);
    return m ? m[1] : null;
};

/**
 * The terms of a `+` chain (`a + b + c`, also through parentheses).
 * @param {object} node - The node.
 * @param {object} r - The helpers of ja-notation.
 * @returns {Array<object>} The terms.
 */
const plusTerms = (node, r) => {
    const call = r.callOf(r.unwrap(node));
    if (call && call.name === '+' && call.receiver && call.args && call.args.length === 1) {
        return [...plusTerms(call.receiver, r), ...plusTerms(call.args[0], r)];
    }
    return [node];
};

/**
 * The receiver of `x.to_s`, or null.
 * @param {object} node - The node.
 * @param {object} r - The helpers of ja-notation.
 * @returns {?object} The receiver.
 */
const toSReceiver = (node, r) => {
    const call = r.callOf(node);
    return call && call.name === 'to_s' && call.receiver && call.args && call.args.length === 0
        ? call.receiver
        : null;
};

/**
 * The arguments of `表示する` from those of `puts`: a joined string whose
 * every term is a string literal or made a string (`.to_s`) is the arguments
 * `表示する` with more than one argument writes (`a.to_s + "は"` → `a, "は"`).
 * @param {Array<object>} args - The Ruby arguments.
 * @param {object} r - The helpers of ja-notation.
 * @returns {Array<object>} The Japanese arguments.
 */
const displayArgs = (args, r) => {
    if (args.length === 1) {
        const terms = plusTerms(args[0], r);
        const isString = (term) => r.typeOf(term) === 'StringNode';
        if (terms.length > 1 && terms.every((term) => isString(term) || toSReceiver(term, r))) {
            return terms.map((term) => r.expression(isString(term) ? term : toSReceiver(term, r)));
        }
    }
    return args.map((arg) => r.expression(arg));
};

/**
 * Whether a node is `console` (the receiver of the console blocks).
 * @param {object} node - The node.
 * @param {object} r - The helpers of ja-notation.
 * @returns {boolean} True if it is.
 */
const isConsole = (node, r) => {
    const call = r.callOf(node);
    return Boolean(call && call.name === 'console' && !call.receiver && (!call.args || call.args.length === 0));
};

/**
 * Whether the receiver of a `puts` / `gets` makes it the console: `console`, or none in a work with
 * the console extension (issue #2378).
 * @param {?object} receiver - The receiver.
 * @param {object} r - The helpers of ja-notation.
 * @param {boolean} bareConsole - Whether the work has the console extension.
 * @returns {boolean} True if it does.
 */
const isConsoleCall = (receiver, r, bareConsole) => (receiver ? isConsole(receiver, r) : bareConsole);

/**
 * `console.puts(x)` (the console block) that is `表示する`, and `puts(x)` in a work with
 * the console extension. `print`, `p` and `say` (and `puts` in the other works)
 * without a receiver are the "say" block of the stage, which the
 * Japanese tab does not have, so `表示する` means only the console (#2623):
 * they are told as commands with no Japanese, and the blocks are not changed.
 * @param {boolean} bareConsole - Whether the work has the console extension.
 * @returns {function(object, object): ?object} The Japanese of a call.
 */
const consoleDisplayFor = (bareConsole) => (call, r) =>
    isConsoleCall(call.receiver, r, bareConsole) ? r.call('表示する', displayArgs(call.args, r)) : null;

/**
 * `console.histogram(@a, 1)` and the other charts of the console, in the Japanese.
 * @param {object} call - The call.
 * @param {object} r - The helpers of ja-notation.
 * @returns {?object} The Japanese.
 */
const consoleChartCall = (call, r) =>
    call.receiver && isConsole(call.receiver, r)
        ? r.call(
              CONSOLE_CHARTS[call.name],
              (call.args || []).map((arg) => r.expression(arg)),
          )
        : null;

/**
 * A method of one value that is a built-in of one argument (`x.to_i` → `整数(x)`).
 * @param {string} name - The built-in.
 * @returns {function(object, object): ?object} The reading.
 */
const builtinOfReceiver = (name) => (call, r) =>
    call.receiver && call.args.length === 0 ? r.call(name, [r.expression(call.receiver)]) : null;

/** What the calls of Smalruby's Ruby are in the Japanese (`puts` is added by `rubyToJaFor`). */
const rubyCalls = {
    histogram: consoleChartCall,
    line_chart: consoleChartCall,
    bar_chart: consoleChartCall,
    rand: (call, r) =>
        call.receiver
            ? null
            : r.call(
                  '乱数',
                  call.args.map((arg) => r.expression(arg)),
              ),
    to_i: builtinOfReceiver('整数'),
    to_s: builtinOfReceiver('文字列'),
    round: builtinOfReceiver('四捨五入'),
    floor: builtinOfReceiver('切り捨て'),
    ceil: builtinOfReceiver('切り上げ'),
    abs: builtinOfReceiver('絶対値'),
    length: builtinOfReceiver('要素数'),
    'include?': (call, r) =>
        call.receiver && call.args.length === 1
            ? r.call('含む', [r.expression(call.receiver), r.expression(call.args[0])])
            : null,
    sqrt: (call, r) =>
        call.receiver && r.typeOf(call.receiver) === 'ConstantReadNode' && r.text(call.receiver) === 'Math'
            ? r.call(
                  '平方根',
                  call.args.map((arg) => r.expression(arg)),
              )
            : null,
};

/**
 * Whether a node is `console.gets` (the input block of the console), or `gets` in a work with the
 * console extension.
 * @param {object} node - The node.
 * @param {object} r - The helpers of ja-notation.
 * @param {boolean} bareConsole - Whether the work has the console extension.
 * @returns {boolean} True if it is.
 */
const isConsoleInput = (node, r, bareConsole) => {
    const call = r.callOf(node);
    return Boolean(
        call &&
        call.name === 'gets' &&
        isConsoleCall(call.receiver, r, bareConsole) &&
        (!call.args || call.args.length === 0),
    );
};

/**
 * An input: `console.gets` (the input block of the console) on its own line,
 * made an integer for `【整数を入力】`. `ask` and `answer` (the question of the
 * stage) are not inputs: the Japanese tab does not have them, so
 * `【外部からの入力】` means only the console (#2623).
 * @param {boolean} bareConsole - Whether the work has the console extension.
 * @returns {object} The table entry.
 */
const rubyInputFor = (bareConsole) => ({
    kindOfAlone: (value, r) => {
        if (isConsoleInput(value, r, bareConsole)) return 'external';
        const call = r.callOf(value);
        const isToI = call && call.name === 'to_i' && call.receiver && call.args && call.args.length === 0;
        return isToI && isConsoleInput(call.receiver, r, bareConsole) ? 'integer' : null;
    },
});

const rubyToJaFor = (bareConsole) => ({
    variable: rubyVariable,
    // The koshien methods have names of their own (`map`, `object`, ...): each reads only a
    // call of `koshien` and gives null for any other, so no name of rubyCalls is taken.
    calls: { ...KOSHIEN_RUBY_CALLS, ...rubyCalls, puts: consoleDisplayFor(bareConsole) },
    keywordCalls: KOSHIEN_RUBY_KEYWORD_CALLS,
    blockCalls: KOSHIEN_RUBY_BLOCK_CALLS,
    input: rubyInputFor(bareConsole),
    passthrough: RUBY_LITERALS,
});

/** The options of `rubyToJa` (ja-notation) for Smalruby's Ruby. */
const SMALRUBY_RUBY_TO_JA = rubyToJaFor(false);

/** The same for a work with the console extension, whose `puts` / `gets` are the console (issue #2378). */
const SMALRUBY_RUBY_TO_JA_BARE_CONSOLE = rubyToJaFor(true);

/** The names of the built-in functions of the Japanese mode, in the order the AI prompt shows them. */
const DNCL_BUILTIN_NAMES = Object.keys(SMALRUBY_JA_NOTATION.functions).filter(
    (name) => !Object.prototype.hasOwnProperty.call(KOSHIEN_FUNCTIONS, name),
);

export {
    DNCL_BUILTIN_NAMES,
    SMALRUBY_JA_NOTATION,
    SMALRUBY_JA_NOTATION_BARE_CONSOLE,
    SMALRUBY_RUBY_TO_JA,
    SMALRUBY_RUBY_TO_JA_BARE_CONSOLE,
    rubyVariable,
};
