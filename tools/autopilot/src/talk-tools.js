'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-tools.js — 見分ける worker（talk-sort-job.js）に渡す道具の中身。`bin/talk-mcp` が MCP の stdio サーバーとして動かす（#6130）。
 *
 * worker には、コマンドを動かす道具もファイルを書く道具も渡さない。できるのは、ここにある 3 つと、ファイルを読むことだけ:
 * - `github_view`・`github_list`: 決めた欄だけを読む。引数はここで組み立てるので、書きこみや、ほかのリポジトリの読み取りは作れない。
 *   関所（outside-text-io.js の `runGate`）を通す。権限の確かめに Bot のトークンが要るので、トークンはこのプロセスだけが持つ。
 * - `submit`: 返事の形を確かめてから置く。合わなければ誤りを返して直させる。
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const outside = require('./outside-text-io');
const { GATE_EXIT } = require('./outside-text');
const { KINDS, checkReply } = require('./talk');
const { checkProposal } = require('./talk-propose');

const VIEW_FIELDS = Object.freeze({
    issue: 'number,title,state,labels,body,comments',
    pr: 'number,title,state,isDraft,labels,body,baseRefName,headRefName,mergeable,comments',
});
const LIST_FIELDS = 'number,title,state,labels,updatedAt';
const OUT_MAX = 60_000;

const TOOLS = Object.freeze([
    {
        name: 'github_view', description: 'このリポジトリの Issue か PR を 1 件読む（本文とコメント）。外の人の文があるものは、番号だけを返す。',
        inputSchema: { type: 'object', properties: { kind: { enum: ['issue', 'pr'] }, number: { type: 'integer', minimum: 1 } }, required: ['kind', 'number'] },
    },
    {
        name: 'github_list', description: 'このリポジトリの Issue か PR の一覧（30 件まで）。search は GitHub の検索の言葉。',
        inputSchema: { type: 'object', properties: { kind: { enum: ['issue', 'pr'] }, search: { type: 'string' }, state: { enum: ['open', 'closed', 'all'] } }, required: ['kind'] },
    },
    {
        name: 'submit', description: '見分けた結果を返す。形が合わなければ誤りが返るので、直してもう一度呼ぶ。受け取られたら終わり。',
        inputSchema: { type: 'object', properties: { reply: { type: 'object', properties: { kind: { enum: [...KINDS] } }, required: ['kind'] } }, required: ['reply'] },
    },
]);

/** 作る前の案を書く worker（autopilot-talk-propose）の submit */
const PROPOSE_TOOLS = Object.freeze(TOOLS.map((x) => (x.name !== 'submit' ? x : {
    name: 'submit', description: '案を返す。形が合わなければ誤りが返るので、直してもう一度呼ぶ。受け取られたら終わり。',
    inputSchema: { type: 'object', properties: { reply: { type: 'object', properties: { text: { type: 'string' }, outside: { type: 'array', items: { type: 'integer' } } }, required: ['text'] } }, required: ['reply'] },
})));

/** Bot のトークン（50 分は使い回す。寿命は 1 時間） */
function createTokenReader() {
    let hit = null;
    return () => {
        if (!hit || Date.now() - hit.at > 50 * 60_000) {
            const token = execFileSync(path.join(__dirname, '..', '..', '..', 'bin', 'bot-token'), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
            hit = { token, at: Date.now() };
        }
        return hit.token;
    };
}

/**
 * @param {object} env AUTOPILOT_REPO・AUTOPILOT_TALK_REPLY_FILE・AUTOPILOT_RESULT_FILE・AUTOPILOT_TALK_JOB（`propose` なら、作る前の案）
 * @param {object} [deps] { runGate, token }（テスト用）
 */
function createTalkTools(env, deps = {}) {
    const runGate = deps.runGate || outside.runGate;
    const token = deps.token || createTokenReader();
    const repo = env.AUTOPILOT_REPO;
    const propose = env.AUTOPILOT_TALK_JOB === 'propose';
    /** 外の人の文に当たった番号。worker が書き忘れても、返事に入れる */
    const met = new Set();
    const say = (text, isError = false) => ({ text, isError });

    const gh = (argv, number) => {
        const out = [];
        const err = [];
        // 関所の記録（AUTOPILOT_OUTSIDE_FILE）は渡さない。書くと、runner が worker を止めてしまう
        const { AUTOPILOT_OUTSIDE_FILE: _, ...rest } = env;
        let code;
        try {
            code = runGate(argv, { ...rest, GH_TOKEN: token(), AUTOPILOT_GATE_REPO: repo },
                { gateDir: path.join(__dirname, '..', 'bin', 'gate'), stdout: (s) => out.push(s), stderr: (s) => err.push(s) });
        } catch { return say('GitHub を読めませんでした。読めなかったと found に書いて、進めてください。', true); }
        if (code === GATE_EXIT.OUTSIDE) {
            met.add(number);
            return say(`#${number} には外の人が書いた文があるので、見せません。中身を推測せず、番号だけを outside に入れて進めてください。`);
        }
        if (code !== 0) return say(`GitHub を読めませんでした（終了コード ${code}）。${err.join('').slice(0, 500)}`, true);
        const text = out.join('');
        return say(`${err.join('')}${text.length > OUT_MAX ? `${text.slice(0, OUT_MAX)}\n…（長いので切りました）` : text}`);
    };

    const handlers = {
        github_view({ kind, number }) {
            if (!Object.hasOwn(VIEW_FIELDS, String(kind)) || !(Number.isInteger(number) && number > 0)) return say('kind は issue か pr、number は番号', true);
            return gh([kind, 'view', String(number), '--repo', repo, '--json', VIEW_FIELDS[kind]], number);
        },
        github_list({ kind, search, state = 'open' }) {
            if (!Object.hasOwn(VIEW_FIELDS, String(kind)) || !['open', 'closed', 'all'].includes(state) || (search !== undefined && typeof search !== 'string')) {
                return say('kind は issue か pr、state は open・closed・all、search は言葉', true);
            }
            return gh([kind, 'list', '--repo', repo, '--state', state, '--limit', '30', ...(search ? [`--search=${search}`] : []), '--json', LIST_FIELDS], null);
        },
        submit({ reply }) {
            const r = (propose ? checkProposal : checkReply)(reply);
            if (r.errors.length) return say(`形が合いません。直して、もう一度 submit を呼んでください。\n${r.errors.join('\n')}`, true);
            const body = { ...r.reply, outside: [...new Set([...r.reply.outside, ...met])].filter(Boolean) };
            fs.writeFileSync(env.AUTOPILOT_TALK_REPLY_FILE, JSON.stringify(body));
            // runner は、この結果のファイルができたら worker を終える。返事を置いたあとに書く
            fs.writeFileSync(env.AUTOPILOT_RESULT_FILE, JSON.stringify({ issue: 0, phase: propose ? 'talk-propose' : 'talk-sort', signal: 'done', summary: propose ? '案を書いた' : `見分けた（${body.kind}）`, hitl: false }));
            return say('受け取りました。これで終わりです。');
        },
    };
    return {
        list: () => (propose ? PROPOSE_TOOLS : TOOLS),
        call(name, args) {
            if (!Object.hasOwn(handlers, String(name))) return say('知らない道具です', true);
            try { return handlers[name](args && typeof args === 'object' ? args : {}); } catch (e) { return say(`できませんでした（${e.code || e.name}）`, true); }
        },
    };
}

/** MCP（JSON-RPC）の 1 つの要求への答え。答えの要らない知らせなら null */
function handleRpc(msg, tools) {
    if (!msg || msg.id === undefined || msg.id === null) return null;
    const ok = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    const params = msg.params || {};
    if (msg.method === 'initialize') {
        return ok({ protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'autopilot-talk', version: '1' } });
    }
    if (msg.method === 'ping') return ok({});
    if (msg.method === 'tools/list') return ok({ tools: tools.list() });
    if (msg.method === 'tools/call') {
        const r = tools.call(params.name, params.arguments);
        return ok({ content: [{ type: 'text', text: r.text }], isError: r.isError });
    }
    return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'method not found' } };
}

module.exports = { TOOLS, createTalkTools, handleRpc };
