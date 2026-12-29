// === Smalruby: This file is Smalruby-specific (answer problems: follow a program line by line) ===
// 日本語のプログラムを 1 行ずつ追い、行の順・変数の値・表示・回数を記録する（純粋関数）。
//
// 読むのはスモウルビーと同じ ja-notation の構文木。式と文の意味は、本物のスモウルビー（VM）に合わせる
// （test/unit/lib/lessons/answer-problems/ で、VM と同じ記録になるかを確かめている）。
// 使えない書き方・計算できない値は、黙って別の結果にせず、行の番号と直し方の分かる文を返して止まる。
// VM は、まだ何も入っていない変数を 0、番号の外れた配列を空の値、0 での割り算を Infinity、数の形の文字（"3"）を数として続けるが、
// ここではそこで止まる（まちがいに気づけるように）。
import { parse } from '@smalruby/ja-notation';
import { jaNotationErrors } from '../../dncl/ja-notation-errors';
import { promiseLineCount } from './program-lines';

/** 記録する行の数の上限。超えたら、終わらないくり返しとみなす。 */
export const STEP_LIMIT = 3000;

/** 止まった理由の種類。 */
export const TRACE_ERRORS = Object.freeze({
    // プログラムとして読めない（打ちまちがい）
    SYNTAX: 'syntax',
    // 動かすと計算できない
    RUNTIME: 'runtime',
    // くり返しが終わらない
    ENDLESS: 'endless',
    // 書き方は正しいが、この実行器では追えない（VM では動くことがある）
    UNSUPPORTED: 'unsupported',
});

/** プログラムを止める誤り。 */
class Stop extends Error {
    constructor(kind, message) {
        super(message);
        this.kind = kind;
    }
}

const fail = (message) => {
    throw new Stop(TRACE_ERRORS.RUNTIME, message);
};
const unsupported = (message = 'この問題では使えない書き方です。') => {
    throw new Stop(TRACE_ERRORS.UNSUPPORTED, message);
};

const number = (value) => (typeof value === 'number' ? value : fail('数ではないものは計算できません。'));
const divisor = (value) => (number(value) === 0 ? fail('0 で割ることはできません。') : value);

/**
 * VM の `=` のブロックと同じくらべ方: 数に見えるものは数として、ほかは大文字と小文字を区別しない文字としてくらべる。
 * @param {number|string|boolean} a - 値。
 * @param {number|string|boolean} b - 値。
 * @returns {boolean} 同じなら true。
 */
const isSame = (a, b) => {
    const isNumeric = (value) => String(value).trim() !== '' && !Number.isNaN(Number(value));
    if (isNumeric(a) && isNumeric(b)) return Number(a) === Number(b);
    return String(a).toLowerCase() === String(b).toLowerCase();
};

const remainder = (a, b) => {
    const rest = a % b;
    // 余りの符号は、割る数に合わせる（-7 % 3 は 2）
    return rest / b < 0 ? rest + b : rest;
};

const ARITHMETIC = {
    '+': (a, b) => a + b,
    '-': (a, b) => a - b,
    '*': (a, b) => a * b,
    '/': (a, b) => a / divisor(b),
    '÷': (a, b) => Math.floor(a / divisor(b)),
    '%': (a, b) => remainder(a, divisor(b)),
    '<': (a, b) => a < b,
    '<=': (a, b) => a <= b,
    '>': (a, b) => a > b,
    '>=': (a, b) => a >= b,
};

const calculate = (operator, a, b) => {
    if (operator === '==') return isSame(a, b);
    if (operator === '!=') return !isSame(a, b);
    const operation = ARITHMETIC[operator] || unsupported();
    const result = operation(number(a), number(b));
    // -0 は 0 にそろえる
    return result === 0 ? 0 : result;
};

/**
 * 文字列の中身（前後の " を外し、\" と \\ を戻す）。
 * @param {string} raw - 書いてあるままの文字列。
 * @returns {string} 中身。
 */
const textOf = (raw) => {
    const inner = raw.slice(1, -1);
    if (/#\{|\\[^"'\\]/.test(inner)) unsupported('この問題では使えない文字の書き方です。');
    return inner.replace(/\\(.)/g, '$1');
};

/**
 * つないで表示するときの、じかに書いた数。小数の形で書いた整数は 1.0 のまま（1.00 も 1.0）、ほかは数（1.50 は 1.5、007 は 7）。
 * @param {object} e - 式の構文木。
 * @returns {?string} 表示。じかに書いた数でなければ null。
 */
const writtenNumber = (e) => {
    if (e.type === 'Number') {
        const value = Number(e.value);
        return e.value.includes('.') && Number.isInteger(value) ? `${value}.0` : String(value);
    }
    const inner = e.type === 'Unary' && e.operator === '-' && e.operand.type === 'Number' && writtenNumber(e.operand);
    return inner ? `-${inner}` : null;
};

/** 1 つのプログラムを追う。 */
class Tracer {
    constructor({ settings, offset, probe, limit }) {
        this.indexBase = settings.indexBase;
        this.offset = offset;
        this.probe = probe;
        this.limit = limit;
        this.vars = new Map();
        this.line = 1;
        // いま回っているくり返し（外側から）。`times` は、中に入ってから回った回数
        this.loops = [];
        this.record = { out: [], steps: [], count: {}, checks: {}, rows: [], rowSteps: [], error: null };
        this.columns = probe
            ? probe.cols.map((col) => {
                  const { program } = parse(`x = ${col}`);
                  return program ? program.body[0].value : null;
              })
            : [];
    }

    has(name) {
        return this.vars.has(name);
    }

    snapshot() {
        const vars = {};
        this.vars.forEach((value, name) => {
            vars[name] = Array.isArray(value) ? value.slice() : value;
        });
        return vars;
    }

    /**
     * 行を動かす直前の様子を記録する。
     * @param {number} line - 本文の行。
     */
    visit(line) {
        this.line = line;
        this.push(line - this.offset);
        if (this.record.steps.length > this.limit) {
            // 終わらないのは、いちばん多く回っているくり返し。その行を指す
            const endless = this.loops.reduce((most, loop) => (loop.times > most.times ? loop : most), {
                line,
                times: 0,
            });
            this.line = endless.line;
            throw new Stop(TRACE_ERRORS.ENDLESS, 'くり返しが終わりません。止まる条件を見直しましょう。');
        }
    }

    push(line) {
        this.record.steps.push({ line, vars: this.snapshot(), out: this.record.out.length });
    }

    tally(table, line) {
        const key = line - this.offset;
        this.record[table][key] = (this.record[table][key] || 0) + 1;
    }

    // --- 式 ---

    array(target) {
        if (target.type !== 'Name') return unsupported();
        if (!this.has(target.name)) return fail(`配列「${target.name}」には、まだ何も入っていません。`);
        const array = this.vars.get(target.name);
        return Array.isArray(array) ? array : fail(`「${target.name}」は配列ではありません。`);
    }

    /**
     * 配列の番号を、JavaScript の番号にする。
     * @param {object} e - `A[i]` の構文木。
     * @returns {{array: Array, at: number}} 配列と、0 からの番号。
     */
    element(e) {
        const array = this.array(e.target);
        const index = this.value(e.index);
        const at = typeof index === 'number' ? index - this.indexBase : NaN;
        if (Number.isInteger(at) && at >= 0 && at < array.length) return { array, at };
        const name = e.target.name;
        if (array.length === 0) return fail(`配列「${name}」は空なので、値を取り出せません。`);
        const last = array.length - 1 + this.indexBase;
        return fail(
            `配列「${name}」の番号が ${index} になりました。使える番号は ${this.indexBase} から ${last} までです。`,
        );
    }

    name(e) {
        if (!this.has(e.name)) return fail(`変数「${e.name}」には、まだ何も入っていません。`);
        const value = this.vars.get(e.name);
        return Array.isArray(value) ? unsupported(`配列「${e.name}」をまるごと使うことはできません。`) : value;
    }

    call(e) {
        if (e.name === '要素数' && e.args.length === 1) return this.array(e.args[0]).length;
        return unsupported(`この問題では「${e.name}」は使えません。`);
    }

    unary(e) {
        if (e.operator === 'not') return !this.truth(e.operand);
        if (e.operator === '-') return calculate('-', 0, this.value(e.operand));
        return unsupported();
    }

    binary(e) {
        if (e.operator === 'and') return this.truth(e.left) && this.truth(e.right);
        if (e.operator === 'or') return this.truth(e.left) || this.truth(e.right);
        return calculate(e.operator, this.value(e.left), this.value(e.right));
    }

    value(e) {
        switch (e.type) {
            case 'Number':
                return Number(e.value);
            case 'String':
                return textOf(e.raw);
            case 'Boolean':
                return e.value;
            case 'Name':
                return this.name(e);
            case 'Index': {
                const { array, at } = this.element(e);
                return array[at];
            }
            case 'Call':
                return this.call(e);
            case 'Unary':
                return this.unary(e);
            case 'Binary':
                return this.binary(e);
            default:
                return unsupported();
        }
    }

    truth(e) {
        const value = this.value(e);
        return typeof value === 'boolean' ? value : fail('条件には、「x > 1」のように、くらべる式を書きます。');
    }

    // --- 文 ---

    write(target, value) {
        if (target.type === 'Index') {
            const { array, at } = this.element(target);
            array[at] = value;
            return;
        }
        if (Array.isArray(this.vars.get(target.name))) {
            unsupported(`配列「${target.name}」をまるごと、1 つの値に替えることはできません。`);
        }
        this.vars.set(target.name, value);
    }

    assign(s) {
        if (s.value.type === 'ArrayLiteral' && s.target.type === 'Name') {
            this.vars.set(
                s.target.name,
                s.value.elements.map((e) => this.value(e)),
            );
            return;
        }
        this.write(s.target, this.value(s.value));
    }

    /**
     * `表示する(…)`。2 つ以上なら、つないで 1 行にする。
     * @param {object} e - 式だけの文の式。
     */
    show(e) {
        if (e.type !== 'Call') unsupported();
        if (e.name !== '表示する') this.call(e);
        if (e.args.length === 0) fail('「表示する( )」の ( ) の中に、表示するものを書きます。');
        const joins = e.args.length > 1;
        this.record.out.push(e.args.map((arg) => (joins && writtenNumber(arg)) || String(this.value(arg))).join(''));
    }

    simple(s) {
        switch (s.type) {
            case 'Assign':
                this.assign(s);
                break;
            case 'OpAssign':
                // 要素への `A[i] += 1` は、スモウルビーでもブロックにできない
                if (s.target.type === 'Index') unsupported('配列の要素は、「A[i] = A[i] + 1」の形で書きます。');
                this.write(s.target, calculate(s.operator, this.value(s.target), this.value(s.value)));
                break;
            case 'ExpressionStatement':
                this.show(s.expression);
                break;
            default:
                unsupported();
        }
    }

    /**
     * 条件を 1 回調べる。
     * @param {object} condition - 条件の式。
     * @param {number} line - 条件の行。
     * @returns {boolean} 条件に合えば true。
     */
    check(condition, line) {
        this.visit(line);
        this.tally('checks', line);
        return this.truth(condition);
    }

    branch(s) {
        const branch = s.branches.find(({ condition, line }) => this.check(condition, line));
        if (branch) this.block(branch.body);
        else if (s.elseBody) this.block(s.elseBody);
    }

    /**
     * 条件に合うあいだ、くり返す。
     * @param {number} line - くり返しの行。
     * @param {function(): boolean} goesOn - 続けるか。
     * @param {function(): void} body - 1 回ぶん。
     */
    loop(line, goesOn, body) {
        const loop = { line, times: 0 };
        this.loops.push(loop);
        while (goesOn()) {
            loop.times++;
            body();
        }
        this.loops.pop();
    }

    /**
     * `i を 1 から 5 まで 1 ずつ増やしながら繰り返す`。i に入れる・i を増やすたびに、終わりをこえたかを調べる。
     * 終わったあとの i は、終わりをこえた値（この例では 6）。
     * @param {object} s - 文。
     */
    counting(s) {
        const up = s.direction === 'up';
        const goesOn = () => {
            this.tally('checks', s.line);
            const [value, end] = [this.value(s.variable), this.value(s.to)];
            return calculate(up ? '<=' : '>=', value, end);
        };
        this.visit(s.line);
        this.write(s.variable, number(this.value(s.from)));
        this.loop(s.line, goesOn, () => {
            this.block(s.body);
            this.visit(s.line);
            this.write(s.variable, calculate(up ? '+' : '-', this.value(s.variable), this.value(s.step)));
        });
    }

    /**
     * 1 つの文を動かす。
     * @param {object} s - 文。
     * @param {boolean} startsLine - 行のはじめの文か（`a = 0, b = 1` は 2 つの文だが、1 行として数える）。
     */
    statement(s, startsLine) {
        if (s.type === 'If') {
            this.branch(s);
        } else if (s.type === 'While') {
            this.loop(
                s.line,
                () => this.check(s.condition, s.line),
                () => this.block(s.body),
            );
        } else if (s.type === 'For') {
            this.counting(s);
        } else {
            this.visit(s.line);
            if (startsLine) this.tally('count', s.line);
            this.simple(s);
        }
    }

    block(statements) {
        statements
            .filter((s) => s.type !== 'Comment')
            .forEach((s, i, all) => {
                const isOnLineOf = (other) => Boolean(other) && other.line === s.line;
                this.statement(s, !isOnLineOf(all[i - 1]));
                const endsLine = !isOnLineOf(all[i + 1]);
                if (this.probe && endsLine && s.line - this.offset === this.probe.line) this.row();
            });
    }

    /** 表の 1 行（指定した行が終わったときの値）。 */
    row() {
        this.record.rows.push(this.columns.map((e) => (e ? this.value(e) : unsupported())));
        this.record.rowSteps.push(this.record.steps.length);
    }

    run(program) {
        try {
            this.block(program.body);
            this.push(null);
        } catch (e) {
            if (!(e instanceof Stop)) throw e;
            this.record.error = { kind: e.kind, message: e.message, line: this.line - this.offset };
        }
        return this.record;
    }
}

/**
 * 日本語のプログラムを 1 行ずつ追う。行の番号は、どれも問題文の番号（冒頭の約束の次の行が 1）。
 * @param {string} source - 日本語のプログラム（冒頭に「問題の約束」があれば、それに従う）。
 * @param {object} [options] - 追い方。
 * @param {{line: number, cols: Array<string>}} [options.probe] - 表: `line` の行が終わるたびに、`cols` の式の値を取る
 *   （「もし」の行を指すと、「そうでなければ」までの全部が終わったとき）。
 * @param {number} [options.limit] - 記録する行の数の上限。
 * @returns {object} 記録。
 *   `steps`: `{line, vars, out}` の配列。次に動く行と、その行が動く直前の変数・表示の行数。最後は `line: null`（終わったあと）。
 *   `out`: 表示の行。`count`: 行ごとの、実行した回数（条件とくり返しの行は入れない）。`checks`: 行ごとの、条件を調べた回数。
 *   `rows`: 表の値。`rowSteps`: 表の各行の値になった時点（`steps` の番号）。
 *   `error`: 止まったときの `{kind, message, line}`（`TRACE_ERRORS`）。最後まで動けば null。止まるまでの記録は残る。
 */
export const traceProgram = (source, { probe = null, limit = STEP_LIMIT } = {}) => {
    const offset = promiseLineCount(source);
    const { program, errors } = parse(source);
    const tracer = new Tracer({ settings: program ? program.settings : {}, offset, probe, limit });
    if (program) return tracer.run(program);
    const [{ message, line }] = jaNotationErrors(source, errors);
    tracer.record.error = { kind: TRACE_ERRORS.SYNTAX, message, line: Math.max(1, line - offset) };
    return tracer.record;
};
