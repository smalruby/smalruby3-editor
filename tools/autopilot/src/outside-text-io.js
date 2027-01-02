'use strict';
/**
 * 外の人の文を worker に見せない関所の I/O（判断は outside-text.js）。
 *
 * - `runGate`: worker の `gh` の代わりに動く（`bin/gate/gh`）。取ったものを**見せる前に**書いた人を確かめる。
 *   先に取り、あとで確かめるので、確かめてから読むまでの間に書きかえられることが無い（書きかえれば編集者として残る）。
 * - `checkThread`: daemon が、始める前と終わりに 1 つの Issue・PR の会話を確かめる。
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('./outside-text');

const MAX_BUFFER = 64 * 1024 * 1024;
/** 権限の覚えを使う時間。関所は呼ばれるたびに新しいプロセスなので、ファイルに置く（同じ人に何度も問わない） */
const PERMISSION_TTL_MS = 10 * 60 * 1000;

/** 関所の置き場を除いた PATH から、本物の gh を探す */
function findRealGh(env, gateDir) {
    const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
    for (const dir of String(env.PATH || '').split(path.delimiter)) {
        if (!dir || real(dir) === real(gateDir)) continue;
        const file = path.join(dir, 'gh');
        try { fs.accessSync(file, fs.constants.X_OK); return file; } catch { /* 次へ */ }
    }
    return null;
}

/** 確かめられなかったことを表す誤り（見せずに終わる） */
class GateUnavailable extends Error {}

/**
 * 権限を引く。協力者でない人（404）は null。ほかの失敗は分からないので {@link GateUnavailable}（人間を外の人と取りちがえない）。
 * @param {object[]} users
 * @param {string} repo
 * @param {{gh:Function, now:number, cacheFile:(string|null)}} io
 * @returns {Object<string,(string|null)>}
 */
function readPermissions(users, repo, io) {
    let cache = {};
    try { cache = JSON.parse(fs.readFileSync(io.cacheFile, 'utf8')) || {}; } catch { /* 無ければ空 */ }
    const out = {};
    let changed = false;
    for (const login of G.permissionLoginsFor(users)) {
        const key = `${repo}/${login}`.toLowerCase();
        const hit = cache[key];
        if (hit && io.now - hit.at >= 0 && io.now - hit.at < PERMISSION_TTL_MS) { out[login] = hit.permission; continue; }
        if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(login)) { out[login] = null; continue; }
        const r = io.gh(['api', `repos/${repo}/collaborators/${login}/permission`, '--jq', '.permission']);
        if (r.status !== 0 && !/HTTP 404|Not Found/i.test(r.stderr)) throw new GateUnavailable(`${login} の権限を確かめられない`);
        out[login] = r.status === 0 ? r.stdout.trim() || null : null;
        cache[key] = { permission: out[login], at: io.now };
        changed = true;
    }
    if (changed && io.cacheFile) try { fs.writeFileSync(io.cacheFile, JSON.stringify(cache), { mode: 0o600 }); } catch { /* 覚えなくても動く */ }
    return out;
}

/**
 * 1 つの Issue・PR の書き手を全部読む（コメントは続きも）。
 * @param {(query:string)=>(string|Promise<string>)} graphql 応答の文字列を返す
 * @returns {Generator} 問い合わせを yield し、最後に texts を返す（同期の関所と非同期の daemon で同じ手順を使う）
 */
function* threadSteps(repo, number, conversation) {
    const texts = [];
    let after = null;
    do {
        const raw = yield G.threadQuery(repo, number, { conversation, after });
        let node;
        try { node = JSON.parse(raw).data.repository.issueOrPullRequest; } catch { node = null; }
        if (!node) throw new GateUnavailable(`#${number} の書いた人を確かめられない`);
        const page = G.threadTexts(node, number);
        if (page.incomplete) throw new GateUnavailable(`#${number} の 1 つのレビューの返信が多すぎて、書いた人を確かめきれない`);
        texts.push(...page.texts);
        after = conversation ? page.next : null;
    } while (after);
    return texts;
}

/**
 * worker の `gh` の 1 回分。終了コードを返す。
 * @param {string[]} argv
 * @param {object} env
 * @param {object} deps { gateDir, stdout, stderr, spawn, now }（テスト用に差し替えられる）
 * @returns {number}
 */
function runGate(argv, env, deps) {
    const spawn = deps.spawn || spawnSync;
    const real = findRealGh(env, deps.gateDir);
    if (!real) { deps.stderr('gh が見つからない\n'); return 127; }
    const passThrough = () => {
        const r = spawn(real, argv, { env, stdio: 'inherit' });
        return r.status === null ? 1 : r.status;
    };
    const repo = env.AUTOPILOT_GATE_REPO;
    if (!repo) return passThrough();
    const call = G.classifyGhCall(argv, repo, env);
    if (call.kind === 'pass') return passThrough();

    const gh = (args) => {
        const r = spawn(real, args, { env, encoding: 'utf8', maxBuffer: MAX_BUFFER });
        return { status: r.status === null ? 1 : r.status, stdout: r.stdout || '', stderr: r.stderr || String((r.error && r.error.message) || '') };
    };
    const io = { gh, now: (deps.now || Date.now)(), cacheFile: deps.cacheFile === undefined
        ? path.join(os.tmpdir(), `autopilot-gate-permissions-${process.getuid ? process.getuid() : 0}.json`) : deps.cacheFile };
    const permsOf = (texts) => readPermissions(texts.map((t) => t.user), repo, io);
    const thread = (number, conversation) => {
        const steps = threadSteps(repo, number, conversation);
        let s = steps.next();
        while (!s.done) {
            const r = gh(['api', 'graphql', '-f', `query=${s.value}`]);
            if (r.status !== 0) throw new GateUnavailable(`#${number} の書いた人を確かめられない`);
            s = steps.next(r.stdout);
        }
        return s.value;
    };
    const refuse = (why) => { deps.stderr(`autopilot の関所: ${why}\n`); return G.GATE_EXIT.REFUSED; };
    // 確かめる前の失敗の文には、--jq の式に当たった値（外の人の文かもしれない）が入ることがあるので、そのまま出さない
    const fail = (r) => {
        const http = /HTTP \d{3}[^\n]*|Could not resolve[^\n]*|no pull requests found[^\n]*|argument required[^\n]*|unknown (?:flag|command)[^\n]*|rate limit[^\n]*/i.exec(r.stderr);
        deps.stderr(`gh が失敗した（終了コード ${r.status || 1}）: ${http ? http[0] : '--jq・--template の式か、引数を確かめる'}\n`);
        return r.status || 1;
    };
    const emit = (r) => { if (r.stderr) deps.stderr(r.stderr); deps.stdout(r.stdout); return r.status; };
    /** 外の人の文があれば、記録して止める。無ければ null */
    const stopIfOutside = (texts) => {
        const found = G.outsideTexts(texts, permsOf(texts));
        if (!found.length) return null;
        if (env.AUTOPILOT_OUTSIDE_FILE) {
            fs.appendFileSync(env.AUTOPILOT_OUTSIDE_FILE, found.map((f) => `${JSON.stringify(f)}\n`).join(''));
        }
        deps.stderr(`autopilot の関所: 外の人が書いた文があるので、中身を出さずに止めた（${G.outsideSummary(found)}）。別の方法で読まず、ここで作業を終える。\n`);
        return G.GATE_EXIT.OUTSIDE;
    };
    const jqOf = (flags) => (flags['--jq'] || [])[0];
    const printJson = (value, jq) => {
        if (jq === undefined) { deps.stdout(`${JSON.stringify(value)}\n`); return 0; }
        // gh の --jq は、null を空の行にする
        const r = spawn('jq', ['-rc', `(${jq}\n) | if . == null then "" else . end`], { env, input: JSON.stringify(value), encoding: 'utf8', maxBuffer: MAX_BUFFER });
        return emit({ status: r.status === null ? 1 : r.status, stdout: r.stdout || '', stderr: r.stderr || '' });
    };

    try {
        if (call.kind === 'refuse') return refuse(call.why);
        if (call.kind === 'thread') {
            let number = call.number;
            if (!number) {
                const r = gh([call.cmd, 'view', ...(call.selector ? [call.selector, '--repo', repo] : []), '--json', 'number', '--jq', '.number']);
                number = Number(r.stdout.trim());
                if (r.status !== 0 || !number) return fail(r);
            }
            if (call.sub === 'checkout') {
                const stop = stopIfOutside(thread(number, false));
                return stop === null ? passThrough() : stop;
            }
            const out = gh(argv);
            if (out.status !== 0) return fail(out);
            const stop = stopIfOutside(thread(number, call.conversation));
            return stop === null ? emit(out) : stop;
        }
        const { flags } = G.splitArgs(argv);
        if (call.kind === 'list') return runList(argv, call, { gh, refuse, emit, fail, printJson, jqOf, permsOf, deps });
        // gh api
        const shaped = ['--jq', '--template', '--include', '--silent'].some((f) => f in flags);
        const out = gh(argv);
        if (out.status !== 0) return fail(out);
        const plain = shaped ? gh(dropShape(argv)) : out;
        const docs = plain.status === 0 ? G.parseJsonDocs(plain.stdout) : null;
        if (!docs) throw new GateUnavailable('応答を読めず、書いた人を確かめられない');
        if (call.kind === 'graphql') {
            const found = G.collectGraphqlTexts(docs, call.text);
            if (found.unknown) return refuse('だれが書いた文か分からない問い合わせは使えない。author{__typename login} と number を足す');
            const texts = [...found.texts];
            for (const n of found.numbers) texts.push(...thread(n.number, false).map((t) => ({ ...t, listed: n.listed })));
            const stop = stopIfOutside(texts.filter((t) => !t.listed));
            if (stop !== null) return stop;
            // 一覧に混ざっただけなら、中身を見せずに断り、作業は続けさせる（`gh pr list` と同じ扱い）
            const listed = texts.filter((t) => t.listed);
            const mixed = [...new Set(G.outsideTexts(listed, permsOf(listed)).map((f) => f.number))];
            if (mixed.length) return refuse(`外の人のもの（#${mixed.join('・#')}）が混ざる一覧なので、見せない。gh pr list・gh issue list で取り直し、外の人のものは開かない`);
            return emit(out);
        }
        if (call.list) {
            const rowsOf = (d) => (Array.isArray(d) ? d.flatMap((x) => (Array.isArray(x) || (x && Array.isArray(x.items)) ? rowsOf(x) : [x])) : d.items || []);
            const rows = docs.flatMap(rowsOf);
            const { rows: shown, hidden } = G.hideOutsideRows(rows, (r) => r.user, permsOf(rows));
            if (!hidden.length) return emit(out);
            if ('--template' in flags || '--include' in flags) return refuse(`外の人のものが混ざる一覧（#${hidden.join('・#')}）。--template・--include を外す`);
            deps.stderr(`autopilot の関所: 外の人のもの（#${hidden.join('・#')}）は題名を隠した。開かない。\n`);
            const first = docs[0];
            return printJson(Array.isArray(first) ? shown : { ...first, items: shown }, jqOf(flags));
        }
        const texts = G.collectRestTexts(docs);
        if (call.number) texts.push(...thread(call.number, false));
        const stop = stopIfOutside(texts);
        return stop === null ? emit(out) : stop;
    } catch (e) {
        if (!(e instanceof GateUnavailable)) throw e;
        deps.stderr(`autopilot の関所: ${e.message}ので、見せない。少し待ってから、もう一度だけ試す。\n`);
        return G.GATE_EXIT.UNAVAILABLE;
    }
}

/** 形を変えるフラグ（--jq など）を外した引数。書いた人を確かめるために、同じものをそのままの JSON で取る */
function dropShape(argv) {
    const out = [];
    for (let i = 0; i < argv.length; i += 1) {
        const a = argv[i];
        if (['-q', '--jq', '-t', '--template'].includes(a)) { i += 1; continue; }
        if (/^(--jq=|--template=|-q.|-t.)/.test(a) || ['-i', '--include', '--silent'].includes(a)) continue;
        out.push(a);
    }
    return out;
}

/** `gh issue|pr list`。作者と一緒に 1 回で取り、外の人のものは題名を隠して出す */
function runList(argv, call, io) {
    const { flags } = call;
    const asked = (flags['--json'] || []).join(',').split(',').filter(Boolean);
    if ('--web' in flags || '-w' in flags || (!asked.length && '--jq' in flags)) return io.refuse('この形の一覧は使えない。--json を付ける');
    const fields = asked.length ? asked : call.cmd === 'pr' ? ['number', 'title', 'headRefName', 'state', 'createdAt'] : ['number', 'state', 'title', 'labels', 'updatedAt'];
    const args = [];
    const base = dropShape(argv);
    for (let i = 0; i < base.length; i += 1) {
        if (base[i] === '--json') { i += 1; continue; }
        if (/^--json=/.test(base[i])) continue;
        args.push(base[i]);
    }
    const r = io.gh([...args, '--json', [...new Set([...fields, 'number', 'author'])].join(',')]);
    if (r.status !== 0) return io.fail(r);
    const all = JSON.parse(r.stdout || '[]');
    const userOf = (row) => G.userFromGhJson(row.author);
    const { rows, hidden } = G.hideOutsideRows(all, userOf, io.permsOf(all.map((row) => ({ user: userOf(row) }))));
    if (hidden.length && '--template' in flags) return io.refuse(`外の人のものが混ざる一覧（#${hidden.join('・#')}）。--template を外す`);
    if (hidden.length) io.deps.stderr(`autopilot の関所: 外の人のもの（#${hidden.join('・#')}）は題名を隠した。開かない。\n`);
    if (!asked.length) {
        io.deps.stdout(rows.map((x) => `${fields.map((f) => (f === 'labels' ? (x.labels || []).map((l) => l.name).join(', ') : x[f])).join('\t')}\n`).join(''));
        return 0;
    }
    const shown = rows.map((x) => Object.fromEntries(fields.map((f) => [f, x[f]])));
    if ('--template' in flags) return io.emit(io.gh(argv));
    return io.printJson(shown, io.jqOf(flags));
}

/**
 * daemon が 1 つの Issue・PR の会話を確かめる。
 * @param {string} repo
 * @param {number} number
 * @param {string} token
 * @param {{gh:Function, resolvePermissions:Function, conversation?:boolean}} deps gh と resolvePermissions は project.js のもの
 * @returns {Promise<object[]>} 外の人の文（{@link G.outsideTexts}）。無ければ空。確かめられなければ throw
 */
async function checkThread(repo, number, token, deps) {
    const steps = threadSteps(repo, number, deps.conversation !== false);
    let s = steps.next();
    while (!s.done) {
        s = steps.next(await deps.gh(['api', 'graphql', '-f', `query=${s.value}`], { token, caller: 'checkOutsideText' }));
    }
    // 権限の問い合わせの一時の失敗で、人間を外の人と取りちがえない（strict は throw する）
    const permissions = await deps.resolvePermissions(repo, s.value.map((t) => t.user), token, { strict: true });
    return G.outsideTexts(s.value, permissions);
}

/** 関所の記録を読む。無ければ空 */
function readOutsideFile(file) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
    return G.parseOutsideRecords(text);
}

module.exports = { runGate, checkThread, readOutsideFile, findRealGh, dropShape };
