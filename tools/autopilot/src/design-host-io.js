'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-host-io.js — 相談のページからホストへの頼み（design-host.js）の、指示書と結果のファイルの受け渡し（#6139・EPIC #6012 の G9）。
 *
 * 置き場は、いまのホストへの頼みと同じ、共有の checkout の `notes/host-handoff/<推測できない名前>/`（git の外。.claude/rules/host-handoff.md）。
 * 指示書の場所と sha256 は、daemon の記録からモニターの案内に出し、人間がホストに貼る。GitHub には書かない・読まない。
 * 結果（RESULT.md）は、自分の記録にある置き場の、ふつうのファイルだけを読む。読んだら・取り下げたら・記録を消したら、置き場ごと消す。
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { sanitizeForSurface } = require('./phases');
const { MAX_RESULT, isWaiting, hostDoc, hostsForWorker, parseHostResult } = require('./design-host');

const BASE = 'notes/host-handoff';
const DIR_RE = /^notes\/host-handoff\/[0-9a-f]{16}$/;
/** 結果のファイルから読む分（バイト）。残す長さ（MAX_RESULT）より多いので、越えた分は捨ててよい */
const MAX_FILE = 64 * 1024;
/** 書き終えたとみなすまでの間。名前を変えずに直に書かれたときに、途中を読まない */
const QUIET_MS = 3000;
const NO_FOLLOW = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
/** 記録にある置き場の絶対パス。形の違うものは触らない */
const dirOf = (cfg, h) => (cfg.repoRoot && typeof h.dir === 'string' && DIR_RE.test(h.dir) ? path.join(cfg.repoRoot, h.dir) : null);

/** 置き場ごと消す。消せなくても進める（指示書が残っても、承認なしには動かない） */
function removeHostFiles(cfg, hosts, log) {
    for (const h of hosts || []) {
        const dir = dirOf(cfg, h);
        try { if (dir) fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { log(`design: ホストへの頼みの置き場を消せない: ${e.message}`); }
    }
}

/** 指示書を書く。消えていたら、同じ中身で書き直す（sha256 が変わらないように） */
function writeDoc(cfg, rec, h) {
    if (!cfg.repoRoot) throw new Error('共有の checkout の場所が分からない');
    const dir = h.dir || `${BASE}/${crypto.randomBytes(8).toString('hex')}`;
    const doc = h.doc || hostDoc(rec, h);
    const to = path.join(cfg.repoRoot, dir);
    fs.mkdirSync(to, { recursive: true });
    fs.writeFileSync(path.join(to, 'INSTRUCTIONS.md'), doc);
    return { dir, sha256: sha256(doc), doc };
}

/** 結果を読む。無ければ null、読んではいけない形なら { bad } */
function readResult(dir, now) {
    let fd;
    try { fd = fs.openSync(path.join(dir, 'RESULT.md'), NO_FOLLOW); } catch (e) { return e.code === 'ENOENT' ? null : { bad: e.code === 'ELOOP' ? 'リンクになっている' : e.code }; }
    try {
        const st = fs.fstatSync(fd);
        if (!st.isFile()) return { bad: 'ふつうのファイルではない' };
        if (now - st.mtimeMs < QUIET_MS) return null;
        const buf = Buffer.alloc(Math.min(st.size, MAX_FILE));
        return parseHostResult(buf.toString('utf8', 0, fs.readSync(fd, buf, 0, buf.length, 0)));
    } finally { fs.closeSync(fd); }
}

/**
 * 待っている頼みを 1 回見回る: 指示書がまだ無ければ書き、結果が戻っていれば記録に入れる。待っている頼みが無ければ何もしない。
 * @param {object} ctx { cfg, state, log }
 * @param {(epic:number, ev:object)=>{ok:boolean, saved?:boolean}} apply 起きたことを状態の機械に通す（design-io.js）
 */
function collectHostResults(ctx, apply) {
    const { cfg, state, log } = ctx;
    const warned = state.designHostWarned || (state.designHostWarned = new Map());
    for (const { epic } of Object.values(state.designs || {})) {
        for (const { n } of ((state.designs[epic] || {}).hosts || []).filter(isWaiting)) {
            const rec = state.designs[epic];
            const h = rec.hosts.find((x) => x.n === n);
            const key = `${epic}:${n}`;
            const warn = (why) => { if (warned.get(key) !== why) { warned.set(key, why); log(`design: #${epic} の頼み ${n}: ${why}`); } };
            try {
                const dir = dirOf(cfg, h);
                const r = dir && h.sha256 ? readResult(dir, cfg.now()) : null;
                if (r && r.bad) { warn(`RESULT.md を読めない: ${r.bad}`); continue; }
                if (r) {
                    const got = apply(epic, { type: 'hostBack', n, state: r.state, text: sanitizeForSurface(r.text, MAX_RESULT + 100) });
                    if (got.ok) log(`design: #${epic} の頼み ${n} の結果が戻った`);
                    // 記録に書けていなければ、置き場は残す。起動し直したときに、もう一度読む（D25）
                    if (got.ok && got.saved) removeHostFiles(cfg, [h], log);
                } else if (!dir || !h.sha256) apply(epic, { type: 'hostIssued', n, ...writeDoc(cfg, rec, h) });
                else if (!fs.existsSync(path.join(dir, 'INSTRUCTIONS.md'))) writeDoc(cfg, rec, h);
            } catch (e) { warn(`指示書を書けないか、結果を読めない: ${e.message}`); }
        }
    }
}

/**
 * 作業中の AI に渡すファイル（D47）。結果が戻ったら書きかえ、AI は案を返す前に読み直す。
 * @returns {(rec:object)=>void} 中身が変わったときだけ書く
 */
function hostsFileWriter(file) {
    let was = '';
    return (rec) => {
        const text = JSON.stringify(hostsForWorker(rec), null, 2);
        if (text === was) return;
        // 読んでいる途中の AI に、半分だけのファイルを見せない
        fs.writeFileSync(`${file}.tmp`, text, { mode: 0o600 });
        fs.renameSync(`${file}.tmp`, file);
        was = text;
    };
}

module.exports = { collectHostResults, removeHostFiles, hostsFileWriter };
