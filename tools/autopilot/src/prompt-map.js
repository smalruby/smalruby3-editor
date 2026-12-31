'use strict';
/**
 * prompt-map.js — 手順書・決まりの大きさの表と、worker の実際のトークンの集計の純粋関数（I/O は `bin/prompt-map`）。
 */

/** 日本語の多い文の、1 文字あたりのトークンの目安（決まりを外した前後の実測から） */
const TOKENS_PER_CHAR = 0.68;

const tokens = (chars) => Math.round((chars * TOKENS_PER_CHAR) / 100) * 100;

const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

/**
 * フェーズごとの大きさの行を作る。
 * @param {object} p
 * @param {string[]} p.phases フェーズ名
 * @param {function(string): number} p.baseChars 起動時に読み込む文（CLAUDE.md・決まり・案内）の文字数
 * @param {function(string): number} p.promptChars 手順書の本体の文字数
 * @param {function(string): Array<{name: string, chars: number}>} p.parts 手順書が指す parts
 * @returns {string} Markdown の表
 */
function renderSizeTable(p) {
    return [
        '| フェーズ | 起動時の決まり | 手順書 | 要るときに読む parts |',
        '|---|---|---|---|',
        ...p.phases.map((phase) => {
            const parts = p.parts(phase).map((x) => `${x.name} ${tokens(x.chars)}`).join('・') || '—';
            return `| ${phase} | ${tokens(p.baseChars(phase))} | ${tokens(p.promptChars(phase))} | ${parts} |`;
        }),
    ].join('\n');
}

/**
 * worker の会話の記録（jsonl の 1 本）から、フェーズとトークンを読む。
 * @param {string} text 記録の全文
 * @returns {{phase: string, first: number, turns: number, cacheWrite: number, cacheRead: number, output: number}|null}
 *   worker の記録でなければ null
 */
function summarizeTranscript(text) {
    const m = text.match(/prompts\/autopilot-([a-z-]+)\.md/);
    if (!m) return null;
    const out = { phase: m[1], first: 0, turns: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
    const seen = new Set();
    for (const line of text.split('\n')) {
        if (!line.includes('"usage"')) continue;
        let message;
        try { message = JSON.parse(line).message; } catch { continue; }
        const u = message && message.usage;
        // 1 つの応答が何行にも分かれて記録されるので、id で 1 回だけ数える
        if (!u || seen.has(message.id)) continue;
        seen.add(message.id);
        const write = u.cache_creation_input_tokens || 0;
        const read = u.cache_read_input_tokens || 0;
        if (!out.turns) out.first = (u.input_tokens || 0) + write + read;
        out.turns += 1;
        out.cacheWrite += write;
        out.cacheRead += read;
        out.output += u.output_tokens || 0;
    }
    return out.turns ? out : null;
}

/**
 * 実際のトークンの表（フェーズごとの中央値）を作る。
 * @param {Array<object>} runs {@link summarizeTranscript} の結果
 * @returns {string} Markdown の表
 */
function renderUsageTable(runs) {
    const phases = [...new Set(runs.map((r) => r.phase))].sort();
    return [
        '| フェーズ | 回数 | 最初の要求 | 要求の数 | cache 書き込み | cache 読み取り | 出力 |',
        '|---|---|---|---|---|---|---|',
        ...phases.map((phase) => {
            const of = runs.filter((r) => r.phase === phase);
            const cols = ['first', 'turns', 'cacheWrite', 'cacheRead', 'output'].map((k) => median(of.map((r) => r[k])));
            return `| ${phase} | ${of.length} | ${cols.join(' | ')} |`;
        }),
    ].join('\n');
}

module.exports = { TOKENS_PER_CHAR, renderSizeTable, summarizeTranscript, renderUsageTable };
