// === Smalruby: This file is Smalruby-specific (answer problems: which line of the program a block is) ===
// 日本語の 1 つの文は、1 つ以上のブロックになる（配列に入れる文は「空にする」と「追加する」、関数の値を使う文は「関数を呼ぶ」
// 「値を受けとる」とその文、`i を 1 から …` は「入れる」「くり返す」「増やす」）。スクリプトのブロックを文ごとにまとめ、行を決める。
//
// 行は変換器（getLineForBlockId）に聞く。行を持たないブロックもあるので、変換器の印（`@ruby:`）と、書いてある順で補う。
import { rubyMarkersOf } from '../../ruby-markers';

const LOOPS = new Set(['control_repeat_until', 'control_forever', 'control_wait_until']);
const BRANCHES = new Set(['control_if', 'control_if_else']);
const SUBSTACKS = ['SUBSTACK', 'SUBSTACK2'];
// 配列の中身を 1 つずつ入れるブロックの印
const ELEMENT = '@ruby:array:literal:element';
// 関数に配列を渡す・関数の値を返す・受けとるブロックの印。どれも、続くブロックといっしょに 1 つの文になる
const HELPER = /^@ruby:(?:list_arg|return):/;
// 関数の始まりで、返す値を空にするブロックの印（日本語には無い）
const RETURN_START = /^@ruby:return:.+:initialize$/;
// くり返しの条件の関数を、次に条件を調べる前に呼び直すブロックの印（くり返しの中のいちばん下にある）
const CHECK_AGAIN = '@ruby:loop_condition_call';
// 文のブロックを持たない Ruby の行
const NO_STATEMENT = /^\s*(?:end|else|def\s.*|#.*)?\s*$/;

/**
 * @typedef {object} Statement
 * @property {string} first 文のはじめのブロックの id。
 * @property {?number} line 日本語の行。
 * @property {string} kind `simple`・`branch`（もし）・`loop`（条件のくり返し）・`counting`（`i を 1 から …` のくり返し）・
 *   `step`（その i を入れる・増やす）。
 * @property {boolean} startsLine 行のはじめの文か（`a = 0, b = 1` は 2 つの文だが、1 行）。
 * @property {Set<string>} helpers 日本語には無い、続くブロックのためのブロックの id。
 */

/**
 * スプライトのブロックを、文にまとめる。
 * @param {object} target - スプライト。
 * @param {object} program - ブロックのもとのプログラム。
 * @param {string} program.ruby - Ruby。
 * @param {function(string): ?number} program.rubyLineOf - ブロックの id → Ruby の行（分からなければ null）。
 * @param {function(number): number} program.jaLineOf - Ruby の行 → 日本語の行。
 * @returns {Map<string, Statement>} 文のブロックの id → 文。
 */
export const statementsOf = (target, { ruby, rubyLineOf, jaLineOf }) => {
    const { blocks, comments } = target;
    const all = [];

    // ブロックの Ruby の行。`x *= 2` のブロックは行を持たないので、中の値のブロックの行にする。
    const rubyLineIn = (id) => {
        const own = rubyLineOf(id);
        if (own) return own;
        return Object.entries(blocks.getBlock(id).inputs)
            .filter(([name, { block }]) => block && !SUBSTACKS.includes(name))
            .reduce((found, [, { block }]) => found || rubyLineIn(block), null);
    };

    // 続いているブロックを、文ごとに分ける（`loop` は、それを中に持つ文）。
    const groupsFrom = (firstId, loop = null) => {
        const groups = [];
        let open = null;
        for (let block = blocks.getBlock(firstId); block; block = blocks.getBlock(block.next)) {
            const comment = block.comment && comments[block.comment];
            const markers = rubyMarkersOf(comment ? comment.text : null);
            const last = groups[groups.length - 1];
            if (block.opcode === 'procedures_definition' || markers.some((m) => RETURN_START.test(m))) continue;
            if (markers.includes(CHECK_AGAIN) && loop) {
                loop.again.push(block.id);
                continue;
            }
            if (markers.includes(ELEMENT) && last) {
                last.ids.push(block.id);
                last.rubyLine = last.rubyLine || rubyLineIn(block.id);
                continue;
            }
            if (!open) {
                open = { ids: [], helpers: new Set(), opcode: null, rubyLine: null, inside: [], again: [] };
                all.push(open);
            }
            open.ids.push(block.id);
            if (markers.some((m) => HELPER.test(m))) {
                open.helpers.add(block.id);
                continue;
            }
            open.opcode = block.opcode;
            open.rubyLine = rubyLineIn(block.id);
            for (const name of SUBSTACKS) {
                const { block: inner } = block.inputs[name] || {};
                if (inner) open.inside.push(groupsFrom(inner, open));
            }
            groups.push(open);
            open = null;
        }
        if (open) groups.push(open);
        return groups;
    };
    const scripts = blocks.getScripts().map(groupsFrom);

    // それでも行の分からない文は、まだどの文のものでもない Ruby の行に、上から順にあてる
    const known = new Set(all.map(({ rubyLine }) => rubyLine));
    const free = ruby
        .split('\n')
        .map((text, i) => ({ text, line: i + 1 }))
        .filter(({ text, line }) => !NO_STATEMENT.test(text) && !known.has(line));
    const unknown = all.filter(({ rubyLine }) => !rubyLine);
    if (unknown.length === free.length) {
        unknown.forEach((group, i) => {
            group.rubyLine = free[i].line;
        });
    }

    const statements = new Map();
    const place = (groups, counter = null) => {
        let before = null;
        groups.forEach(({ ids, helpers, opcode, rubyLine, inside, again }, i) => {
            let line = rubyLine ? jaLineOf(rubyLine) : null;
            let kind = 'simple';
            if (BRANCHES.has(opcode)) kind = 'branch';
            if (LOOPS.has(opcode)) kind = 'loop';
            // `i を 1 から …` は、i に入れる文と、くり返す文が、日本語では同じ行になる
            if (kind === 'loop' && line !== null && before && before.line === line) {
                kind = 'counting';
                before.kind = 'step';
            }
            // i を増やすブロックは、くり返しの中のいちばん下
            if (counter && i === groups.length - 1) {
                kind = 'step';
                line = counter.line;
            }
            const statement = { first: ids[0], line, kind, helpers, startsLine: !before || before.line !== line };
            ids.forEach((id) => statements.set(id, statement));
            // 条件を調べ直すのは、同じくり返しの文が、呼び直すブロックから始まるのと同じ
            const recheck = { ...statement, first: again[0], helpers: new Set(again) };
            again.forEach((id) => statements.set(id, recheck));
            inside.forEach((group) => place(group, kind === 'counting' ? statement : null));
            before = statement;
        });
    };
    scripts.forEach((groups) => place(groups));
    return statements;
};
