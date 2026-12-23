'use strict';
/**
 * judgment-ledger-io.js — 迷った判断・見送りの台帳の I/O（#4281）。判断は `judgment-ledger.js`（純粋関数）。
 *
 * 置き場は daemon と同じ checkout（main checkout）の `tmp/autopilot-judgments.jsonl`。worker は worktree で動くので、
 * root は `fyi-skips-io.js` の `mainRootOf`（git の共通のディレクトリの親）で決める。
 */
const fs = require('fs');
const path = require('path');
const J = require('./judgment-ledger');

/** @param {string} root @returns {string} */
function judgmentsPath(root) { return path.join(root, J.JUDGMENTS_FILE); }

/**
 * 台帳を読む。無ければ空。
 * @param {string} root
 * @returns {object[]}
 */
function readJudgments(root) {
    try {
        return J.parseJudgments(fs.readFileSync(judgmentsPath(root), 'utf8'));
    } catch (e) {
        return [];
    }
}

function appendLines(root, entries) {
    if (!entries.length) return;
    const file = judgmentsPath(root);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, entries.map((e) => `${JSON.stringify(e)}\n`).join(''));
}

/**
 * 判断を 1 件足す（1 行の追記）。
 * @param {string} root
 * @param {object} input {@link J.newJudgmentEntry} の input
 * @param {number} nowMs
 * @returns {{ok:boolean, entry?:object, errors?:string[]}}
 */
function addJudgment(root, input, nowMs) {
    const entry = J.newJudgmentEntry(input, { nowMs });
    const v = J.validateJudgment(entry);
    if (!v.ok) return { ok: false, errors: v.errors };
    appendLines(root, [entry]);
    return { ok: true, entry };
}

/**
 * まとめて取り込む（いまの EPIC へのさかのぼり）。同じ id がもう台帳にあれば足さない（何度流しても同じ）。
 * @param {string} root
 * @param {object[]} inputs
 * @param {number} nowMs
 * @returns {{added:number, skipped:number}}
 */
function importJudgments(root, inputs, nowMs) {
    const have = new Set(readJudgments(root).filter((e) => e.type === 'judgment').map((e) => e.id));
    const out = [];
    let skipped = 0;
    for (const input of inputs || []) {
        const e = J.newJudgmentEntry(input, { nowMs });
        if (!J.validateJudgment(e).ok || have.has(e.id)) { skipped++; continue; }
        have.add(e.id);
        out.push(e);
    }
    appendLines(root, out);
    return { added: out.length, skipped };
}

/**
 * 人間に聞いた印を足す（聞いた判断は、次から数えない）。
 * @param {string} root
 * @param {Array<{key:string, ids:string[], issue?:number}>} asked
 * @param {number} nowMs
 */
function appendAsked(root, asked, nowMs) {
    appendLines(root, (asked || []).map((a) => J.newAskedEntry(a, { nowMs })).filter((e) => J.validateJudgment(e).ok));
}

module.exports = { judgmentsPath, readJudgments, addJudgment, importJudgments, appendAsked };
