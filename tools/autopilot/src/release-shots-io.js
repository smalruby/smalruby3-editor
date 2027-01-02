'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-shots-io.js — 受け入れ確認で AI が撮った画面の置き場の読み書き（#6075。判断は release-view.js）。
 *
 * 置き場は main checkout の状態の置き場（worker は worktree で動くので、そこに書くとモニターから見えない）:
 *   `<tmp/autopilot-state>/release-shots/<Issue>/round-<N>/<版>/R1-<中身の hash>.png` と、同じ名前の `.json`（説明・時刻）。
 * 撮れていないときは `R1-missing.json` に訳を置く。git に入れない。前の版も残し、Issue が閉じたら {@link sweepShots} が消す。
 * 1 枚ごとに別のファイルにするので、worker とセッションの AI が同時に足しても、片方が消えない。
 *
 * 合意した絵は main checkout の `notes/epic-<Issue>/screens/`（か、その 1 つ上）にある。
 * 読むときは、名前の形を確かめたうえで、シンボリックリンク・画像でないもの・大きすぎるものを断る。
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { isPictureName, SHOT_VERSION_RE, SHOT_FILE_RE, shotDirsToDrop } = require('./release-view');
const { markPlace } = require('./release-marks');

/** 1 枚の大きさの上限 */
const SHOT_BYTES_MAX = 8 * 1024 * 1024;
/** 1 つの観点・1 つの版の枚数の上限（確認ページの SHOT_MAX_PER_POINT と同じ） */
const SHOT_COUNT_MAX = 12;
const TEXT_MAX = 200;

function shotsRoot(repoRoot, env = process.env) {
    return path.join(env.AUTOPILOT_STATE_DIR || path.join(repoRoot, 'tmp', 'autopilot-state'), 'release-shots');
}

/** 中身の頭で画像の種類を見分ける（名前を信じない。SVG はスクリプトを持てるので通さない） */
function sniffImage(buf) {
    if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return { ext: 'png', type: 'image/png' };
    if (buf.length >= 3 && buf.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return { ext: 'jpg', type: 'image/jpeg' };
    if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return { ext: 'webp', type: 'image/webp' };
    return null;
}

const positive = (v) => (/^[1-9]\d{0,8}$/.test(String(v)) ? Number(v) : null);

/** 版を頭の 7 桁にそろえる。形が違えば null */
function shortVersion(v) {
    const s = String(v || '').toLowerCase();
    return /^[0-9a-f]{7,40}$/.test(s) ? s.slice(0, 7) : null;
}

/** 1 つの版の置き場。どの部分も形を確かめてからつなぐ */
function versionDir(root, { issue, round, version }) {
    const n = positive(issue);
    const r = positive(round);
    if (!n || !r || !SHOT_VERSION_RE.test(String(version))) return null;
    return [root, String(n), `round-${r}`, version];
}

function target(p) {
    const version = shortVersion(p.version);
    const parts = version && versionDir(p.root, { ...p, version });
    if (!parts) throw new Error('issue・round は正の整数、version は commit の SHA（7 桁以上）で渡してください');
    if (!/^R\d{1,3}$/.test(String(p.point))) throw new Error('point は R1 の形で渡してください');
    return path.join(...parts);
}

/** 途中で止まっても壊れたファイルを見せないよう、別の名前で書いてから置きかえる */
function writeWhole(file, data) {
    const work = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(work, data);
    fs.renameSync(work, file);
}

/**
 * 撮った画面を 1 枚足す。同じ中身なら増えない。
 * @param {{root:string, issue:number, round:number, version:string, point:string, file:string, caption?:string, replace?:boolean, now:number}} p
 *   replace は、同じ版・同じ観点の前の絵を外してから足す（撮り直し）
 * @returns {string} 置いたファイルの名前
 */
function addShot(p) {
    const dir = target(p);
    const size = fs.statSync(p.file).size;
    if (size > SHOT_BYTES_MAX) throw new Error(`画像が大きすぎます（${size} バイト。上限 ${SHOT_BYTES_MAX}）`);
    const data = fs.readFileSync(p.file);
    const kind = sniffImage(data);
    if (!kind) throw new Error('画像（PNG・JPEG・WebP）ではありません');
    fs.mkdirSync(dir, { recursive: true });
    const base = `${p.point}-${crypto.createHash('sha256').update(data).digest('hex').slice(0, 12)}`;
    const name = `${base}.${kind.ext}`;
    const old = fs.readdirSync(dir).filter((f) => SHOT_FILE_RE.test(f) && f.startsWith(`${p.point}-`) && f !== name);
    if (!p.replace && old.length >= SHOT_COUNT_MAX) throw new Error(`1 つの観点に置けるのは ${SHOT_COUNT_MAX} 枚までです`);
    writeWhole(path.join(dir, name), data);
    writeWhole(path.join(dir, `${base}.json`), JSON.stringify({ caption: String(p.caption || '').slice(0, TEXT_MAX), takenAt: p.now }));
    const drop = (p.replace ? old.flatMap((f) => [f, `${f.slice(0, f.lastIndexOf('.'))}.json`]) : []).concat(`${p.point}-missing.json`);
    for (const f of drop) fs.rmSync(path.join(dir, f), { force: true });
    return name;
}

/** 撮れていない訳を置く（同じ版で撮れたら消える） */
function addMissing(p) {
    const dir = target(p);
    const reason = String(p.reason || '').trim();
    if (!reason) throw new Error('撮れていない訳を書いてください');
    fs.mkdirSync(dir, { recursive: true });
    writeWhole(path.join(dir, `${p.point}-missing.json`), JSON.stringify({ missing: reason.slice(0, TEXT_MAX), takenAt: p.now }));
}

function dirNames(dir) {
    try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
}
function readNote(file) {
    try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
const text = (v) => (typeof v === 'string' ? v.slice(0, TEXT_MAX) : '');

/**
 * 1 つの Issue の絵と、撮れていない訳の一覧（全部の回・全部の版）。
 * @returns {Array<{round:number, version:string, point:string, file:string, caption:string, missing:string, takenAt:number}>}
 */
function listShots(root, issue) {
    const out = [];
    const n = positive(issue);
    if (!n) return out;
    for (const r of dirNames(path.join(root, String(n)))) {
        const round = r.startsWith('round-') ? positive(r.slice(6)) : null;
        if (!round) continue;
        for (const version of dirNames(path.join(root, String(n), r)).filter((v) => SHOT_VERSION_RE.test(v)).sort()) {
            const dir = path.join(root, String(n), r, version);
            for (const f of fs.readdirSync(dir).sort()) {
                const shot = SHOT_FILE_RE.exec(f);
                const none = /^(R\d{1,3})-missing\.json$/.exec(f);
                if (!shot && !none) continue;
                const note = readNote(path.join(dir, none ? f : `${f.slice(0, f.lastIndexOf('.'))}.json`));
                out.push({
                    round, version, point: (shot || none)[1], file: shot ? f : '', caption: shot ? text(note.caption) : '',
                    missing: none ? text(note.missing) || '訳は書かれていない' : '', takenAt: Number.isFinite(note.takenAt) ? note.takenAt : 0,
                });
            }
        }
    }
    return out;
}

/**
 * 決めた場所の中の画像を 1 枚読む。途中にシンボリックリンクがあれば、場所の中を指していても断る。
 * @param {string} root
 * @param {string[]} parts 形を確かめた名前だけを渡す
 * @returns {{type:string, data:Buffer}|null}
 */
function readImageInside(root, parts) {
    let fd = null;
    try {
        const file = path.join(fs.realpathSync(root), ...parts);
        if (fs.realpathSync(file) !== file) return null;
        fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
        const st = fs.fstatSync(fd);
        if (!st.isFile() || st.size > SHOT_BYTES_MAX) return null;
        const data = fs.readFileSync(fd);
        const kind = sniffImage(data);
        return kind ? { type: kind.type, data } : null;
    } catch {
        return null;
    } finally {
        if (fd != null) fs.closeSync(fd);
    }
}

/** 撮った画面を読む */
function readShot(root, q) {
    const parts = versionDir(root, q);
    return parts && SHOT_FILE_RE.test(String(q.file)) ? readImageInside(root, [...parts.slice(1), q.file]) : null;
}

/** 画像の大きさ（PNG だけ。ほかの形は null） */
function pngSize(buf) {
    return buf.length >= 24 && sniffImage(buf)?.ext === 'png' ? { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) } : null;
}

/**
 * 印の絵をたどる（#6077）。AI が、絵のファイルを開いて、印の所を見られるようにする。
 * @param {string} root
 * @param {number} issue
 * @param {object} mark release-marks.js の印
 * @returns {{path:string, place:string, width?:number, height?:number, px?:{x:number, y:number}}|null} 絵が無ければ null
 */
function locateMark(root, issue, mark) {
    const q = { issue, round: mark.round, version: mark.version, file: mark.file };
    const shot = readShot(root, q);
    if (!shot) return null;
    const size = pngSize(shot.data);
    return {
        path: path.join(...versionDir(root, q), mark.file), place: markPlace(mark),
        ...(size ? { ...size, px: { x: Math.round(mark.x * size.width / 100), y: Math.round(mark.y * size.height / 100) } } : {}),
    };
}

/** 合意した絵を読む。置き場は Issue の番号から決め、本文に書かれたパスは使わない */
function readAgreed(repoRoot, { issue, file }) {
    const n = positive(issue);
    if (!n || typeof file !== 'string' || !isPictureName(file)) return null;
    const root = path.join(repoRoot, 'notes');
    return readImageInside(root, [`epic-${n}`, 'screens', file]) || readImageInside(root, [`epic-${n}`, file]);
}

/** 最後に足した時刻。版のフォルダは回のフォルダの下に増えるので、Issue のフォルダの時刻だけでは古く見える */
function lastChanged(dir) {
    return Math.max(...[dir, ...dirNames(dir).map((r) => path.join(dir, r))].map((d) => fs.statSync(d).mtimeMs));
}

/**
 * 閉じた Issue の絵を消す。板を読み直せたときだけ呼ぶ。
 * @param {{root:string, items:object[], now:number}} p
 * @returns {number[]} 消した Issue
 */
function sweepShots({ root, items, now }) {
    const dirs = dirNames(root).filter((d) => positive(d)).map((d) => ({ issue: Number(d), at: lastChanged(path.join(root, d)) }));
    const drop = shotDirsToDrop(dirs, items, now);
    for (const n of drop) fs.rmSync(path.join(root, String(n)), { recursive: true, force: true });
    return drop;
}

module.exports = { SHOT_BYTES_MAX, shotsRoot, shortVersion, addShot, addMissing, listShots, readShot, readAgreed, locateMark, sweepShots };
