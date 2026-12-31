// SPDX-License-Identifier: MIT
// The helpers of the tests: they read the JSON test data (./data/, shared with
// the other implementations; see ../README.md) and make the tables the data names.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPrism } from '@ruby/prism';

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');

/**
 * Read a file of the test data.
 * @param {string} name - The file in ./data/ (`parse.json`, ...).
 * @returns {object} Its content.
 */
const readData = (name) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8'));

/**
 * Keep only what JSON keeps (no undefined, no functions, no classes), so a
 * result can be compared with the data.
 * @param {unknown} value - A result.
 * @returns {unknown} The same as JSON.
 */
const plain = (value) => JSON.parse(JSON.stringify(value));

/**
 * The tables the data names. Each implementation makes them in its own language:
 * - `none`: no table (the names are local variables, there is no function).
 * - `plain`: `表示する` is `puts` `整数(x)` is `x.to_i` (a function that needs its argument) and
 *   `乱数(a, b)` is `rand(a..b)`.
 * - `gets`: an input is `gets` by itself (`x = gets`, `x = gets.to_i` for `【整数を入力】`).
 * - `keywords`: functions whose Ruby takes keyword arguments: `記録する(x)` is
 *   `record(result: x)` and `置く(a, b, c)` is `place(a, at: b, size: c)`. Ruby → Japanese,
 *   `start(name: x) do ... end` is `始める(x)` with the statements of its block below it.
 * - `results`: an array is `名前_list`; `x = 集める(a)` writes the result into
 *   `x` (`collect(a, into: x_list)`), the second argument of `探す(a, B)` is an
 *   array, `選ぶ(a)` says why its argument is wrong when it is not a string.
 * - `scripts`: the statements after an endless loop of the program are a script of their own.
 */
const TABLES = {
    none: {},
    scripts: { scriptEndsAtEndlessLoop: () => true },
    plain: {
        functions: {
            表示する: { build: (args, ruby) => ruby.send(null, 'puts', args) },
            乱数: { build: (args, ruby) => ruby.send(null, 'rand', [ruby.range(args[0], args[1])]) },
            整数: { build: (args, ruby) => (args.length === 1 ? ruby.send(args[0], 'to_i') : null) },
        },
    },
    gets: {
        input: (kind, ruby) => {
            const gets = ruby.send(null, 'gets', null);
            return { before: [], value: kind === 'integer' ? ruby.send(gets, 'to_i') : gets };
        },
    },
    keywords: {
        functions: {
            記録する: {
                build: (args, ruby) =>
                    args.length === 1 ? ruby.send(null, 'record', [ruby.keywords({ result: args[0] })]) : null,
            },
            置く: {
                build: (args, ruby) =>
                    args.length === 3
                        ? ruby.send(null, 'place', [args[0], ruby.keywords({ at: args[1], size: args[2] })])
                        : null,
            },
        },
    },
    results: {
        variable: (name, { array }) => (array ? `${name}_list` : name),
        functions: {
            表示する: { build: (args, ruby) => ruby.send(null, 'puts', args) },
            集める: {
                assignsArray: true,
                build: (args, ruby, target) =>
                    args.length === 1 ? ruby.send(null, 'collect', [args[0], ruby.keywords({ into: target })]) : null,
            },
            探す: {
                arrayArgument: 1,
                build: (args, ruby) => (args.length === 2 ? ruby.send(null, 'find', args) : null),
            },
            選ぶ: {
                build: (args, ruby) =>
                    args.length === 1 && ruby.isString(args[0])
                        ? ruby.send(null, 'pick', args)
                        : ruby.fail('「選ぶ」には文字列を書いてください'),
            },
        },
    },
};

/**
 * Whether the keyword arguments of a call are just these (in any order).
 * @param {object} call - The call (`keywords` is `{name: node}`).
 * @param {Array<string>} names - The keywords.
 * @returns {boolean} True if they are.
 */
const hasKeywords = (call, names) => {
    const keys = Object.keys(call.keywords);
    return keys.length === names.length && names.every((name) => keys.includes(name));
};

// The Ruby → Japanese side of the `keywords` table.
TABLES.keywords.keywordCalls = {
    record: (call, r) =>
        !call.receiver && call.args.length === 0 && hasKeywords(call, ['result'])
            ? r.call('記録する', [r.expression(call.keywords.result)])
            : null,
    place: (call, r) =>
        !call.receiver && call.args.length === 1 && hasKeywords(call, ['at', 'size'])
            ? r.call('置く', [
                  r.expression(call.args[0]),
                  r.expression(call.keywords.at),
                  r.expression(call.keywords.size),
              ])
            : null,
};

// `start(name: x) do ... end` (with no block parameter) is `始める(x)` and the statements of the
// block below it, at the same level.
TABLES.keywords.blockCalls = {
    start: (call, r) =>
        !call.receiver && call.args.length === 0 && hasKeywords(call, ['name'])
            ? r.call('始める', [r.expression(call.keywords.name)])
            : null,
};

// `collect(a, into: x_list)` is `x = 集める(a)`: a statement that gives the variable a value.
TABLES.results.keywordCalls = {
    collect: (call, r) => {
        if (call.receiver || call.args.length !== 1 || !hasKeywords(call, ['into'])) return null;
        if (r.typeOf(call.keywords.into) === 'NilNode') {
            r.fail('入れる変数がありません', call.keywords.into);
            return r.keep(call.node);
        }
        const target = r.expression(call.keywords.into);
        if (r.typeOf(call.keywords.into) === 'GlobalVariableReadNode') return r.keep(call.node);
        if (target.type !== 'Name' || !target.name.endsWith('_list')) return null;
        return r.assign(
            { ...target, name: target.name.slice(0, -'_list'.length) },
            r.call('集める', [r.expression(call.args[0])]),
        );
    },
};

/**
 * Whether a node is `gets` with no receiver and no argument.
 * @param {object} node - A prism node.
 * @param {object} r - The helpers of readRuby.
 * @returns {boolean} True if it is.
 */
const isGets = (node, r) => {
    const call = r.callOf(node);
    return Boolean(call && call.name === 'gets' && !call.receiver && (!call.args || call.args.length === 0));
};

// The Ruby → Japanese side of the `gets` table.
TABLES.gets.input.kindOfAlone = (value, r) => {
    if (isGets(value, r)) return 'external';
    const call = r.callOf(value);
    return call && call.name === 'to_i' && isGets(call.receiver, r) ? 'integer' : null;
};

/**
 * A JaAST without the keys that say where a node is.
 * @param {unknown} node - A node, or a value of one.
 * @param {Array<string>} keys - The keys of the positions.
 * @returns {unknown} The node without them.
 */
const withoutPositions = (node, keys) => {
    if (Array.isArray(node)) return node.map((n) => withoutPositions(n, keys));
    if (!node || typeof node !== 'object') return node;
    const out = {};
    Object.entries(node).forEach(([key, value]) => {
        if (!keys.includes(key)) out[key] = withoutPositions(value, keys);
    });
    return out;
};

let loading = null;

/**
 * The parse function of prism (`parse(source)` gives `{value, comments, errors}`), loaded once.
 * The parse of `@ruby/prism` 2.x takes the UTF-8 bytes of the source.
 * @returns {Promise<function(string): object>} The parse function.
 */
const prism = () => {
    if (!loading) {
        loading = loadPrism().then((parse) => {
            const encoder = new TextEncoder();
            return (source, options) => parse(encoder.encode(source), options);
        });
    }
    return loading;
};

export { plain, prism, readData, TABLES, withoutPositions };
