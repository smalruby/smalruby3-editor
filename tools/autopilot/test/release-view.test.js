'use strict';
/** release-view.test.js — モニターの中の確認の画面: 合意した絵・いまの画面・版の決め方と、絵の置き場の守り（#6075）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const v = require('../src/release-view');
const io = require('../src/release-shots-io');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'release-view-'));
const BODY = ['## ほかの節', '| `no.png` | 表ではない |', '## 合意した画面の絵', '置き場は `notes/epic-7/`。', '',
    '| 絵（`screens/`） | 中身 |', '|---|---|', '| `human-pc.png` | 人間の番 |', '| `bad-pc.png`・`screens/bad-dark.png` | 気になる |',
    '| `../secret.png`・`/etc/a.png`・`a.svg`・`x/y.png` | だめ |', '## 次', '| `after.png` | 外 |'].join('\n');

test('合意した絵の名前は、本文の「合意した画面の絵」の表からだけ取り、フォルダをまたぐ名前・画像でない名前は捨てる', () => {
    assert.deepStrictEqual(v.parseAgreedPictures(BODY), [
        { name: 'human-pc.png', caption: '人間の番' }, { name: 'bad-pc.png', caption: '気になる' }, { name: 'bad-dark.png', caption: '気になる' }]);
    assert.deepStrictEqual(v.parseAgreedPictures(''), []);
});

const pictures = v.parseAgreedPictures(BODY);
const point = (o = {}) => ({ id: 'R1', title: '題', open: '', do: 'する', ok: '1 行が出る', agreed: '', look: '', carriedFrom: null, ...o });
test('合意した絵: ある・決めていない・表に無い・ファイルが無い。無いときは訳と、何を見ればよいかを必ず出す（D17）', () => {
    const all = () => true;
    assert.deepStrictEqual(v.agreedOf(point({ agreed: '`human-pc.png`' }), pictures, all), { shots: [{ name: 'human-pc.png', caption: '人間の番' }], why: '', look: '' });
    assert.deepStrictEqual(v.agreedOf(point(), pictures, all), { shots: [], why: '合意した絵は無い', look: '1 行が出る' });
    assert.strictEqual(v.agreedOf(point({ look: '音が鳴る' }), pictures, all).look, '音が鳴る');
    assert.match(v.agreedOf(point({ agreed: 'other.png' }), pictures, all).why, /other\.png.*表に無い/);
    assert.match(v.agreedOf(point({ agreed: 'human-pc.png' }), pictures, () => false).why, /human-pc\.png.*見つかりません/);
    assert.strictEqual(v.agreedOf(point({ ok: '', do: '', agreed: '' }), [], all).look, '題');
    assert.match(v.agreedOf(point({ agreed: 'human-pc.png' }), null, all).why, /読めません/);
});

const rec = (o = {}) => ({ round: 2, version: 'aaaaaaa', point: 'R1', file: 'R1-000000000001.png', caption: '', takenAt: 1, missing: '', ...o });
test('いまの画面: いちばん新しく撮った版だけを出し、撮った版が付く。関わらない観点は前の版のまま（D9）', () => {
    const recs = [rec(), rec({ version: 'bbbbbbb', file: 'R1-000000000002.png', takenAt: 5 }), rec({ point: 'R2', takenAt: 9 })];
    const now = v.nowOf(point(), recs, 2);
    assert.deepStrictEqual([now.version, now.shots.map((s) => s.file), now.why], ['bbbbbbb', ['R1-000000000002.png'], '']);
    assert.strictEqual(v.nowOf(point({ id: 'R2' }), recs, 2).version, 'aaaaaaa');
});
test('いまの画面: 撮れていないときは訳を出す。ほかの回の同じ番号の絵は混ぜず、引き継いだ観点だけ前の回の絵を使う', () => {
    assert.match(v.nowOf(point(), [], 2).why, /まだ撮れていません/);
    assert.match(v.nowOf(point(), [rec({ file: '', missing: '音なので絵にできない' })], 2).why, /まだ撮れていません（音なので絵にできない）/);
    assert.strictEqual(v.nowOf(point(), [rec({ round: 1 })], 2).shots.length, 0);
    assert.strictEqual(v.nowOf(point({ carriedFrom: 1 }), [rec({ round: 1 })], 2).shots.length, 1);
    // 新しい版で撮れなかったときに、前の版の絵を「いま」として出さない
    const r = v.nowOf(point(), [rec(), rec({ version: 'bbbbbbb', file: '', missing: 'CI が落ちた', takenAt: 9 })], 2);
    assert.deepStrictEqual([r.shots.length, /CI が落ちた/.test(r.why)], [0, true]);
});

test('だれの番かの札', () => {
    const it = { aiStatus: 'Release Check', hitl: true };
    assert.strictEqual(v.viewTurn(it, false).label, '人間の番');
    assert.strictEqual(v.viewTurn({ ...it, turn: { state: 'checking' } }, false).label, 'AI が確かめ中');
    assert.strictEqual(v.viewTurn({ ...it, turn: { state: 'fixing' } }, false).label, 'AI が直し中');
    assert.strictEqual(v.viewTurn({ ...it, hitl: false }, false).label, 'AI の番');
    assert.strictEqual(v.viewTurn(it, true).label, 'AI の番');
});

test('置き場: 足す → 一覧 → 読む。版ごとに分かれ、前の版も残る。同じ絵を 2 回足しても増えない。撮れていない訳は、撮れたら消える', () => {
    const dir = tmp();
    const root = path.join(dir, 'shots');
    const src = path.join(dir, 'a.png');
    fs.writeFileSync(src, PNG);
    const add = (o = {}) => io.addShot({ root, issue: 7, round: 2, version: 'AAAAAAA0123', point: 'R1', file: src, caption: 'c', now: 1, ...o });
    io.addMissing({ root, issue: 7, round: 2, version: 'aaaaaaa', point: 'R1', reason: 'CI 待ち', now: 0 });
    assert.strictEqual(io.listShots(root, 7)[0].missing, 'CI 待ち');
    add(); add();
    add({ version: 'bbbbbbb', now: 2 });
    const list = io.listShots(root, 7);
    assert.deepStrictEqual(list.map((r) => [r.round, r.version, r.point, r.missing]), [[2, 'aaaaaaa', 'R1', ''], [2, 'bbbbbbb', 'R1', '']]);
    assert.deepStrictEqual(io.readShot(root, { issue: 7, round: 2, version: 'aaaaaaa', file: list[0].file }), { type: 'image/png', data: PNG });
    assert.deepStrictEqual(io.listShots(root, 8), []);
    // 撮り直し: 同じ版・同じ観点の前の絵を外す
    fs.writeFileSync(src, Buffer.concat([PNG, Buffer.from('2')]));
    add({ version: 'bbbbbbb', now: 3, replace: true });
    assert.strictEqual(io.listShots(root, 7).filter((r) => r.version === 'bbbbbbb').length, 1);
});

test('置き場に足すとき: 画像でない・大きすぎる・版や観点の形が違う・枚数の上限は断る', () => {
    const dir = tmp();
    const src = path.join(dir, 'a.png');
    fs.writeFileSync(src, '<svg onload=alert(1)>');
    const base = { root: path.join(dir, 's'), issue: 7, round: 1, version: 'aaaaaaa', point: 'R1', file: src, now: 1 };
    assert.throws(() => io.addShot(base), /画像/);
    fs.writeFileSync(src, Buffer.concat([PNG, Buffer.alloc(io.SHOT_BYTES_MAX)]));
    assert.throws(() => io.addShot(base), /大きすぎ/);
    fs.writeFileSync(src, PNG);
    for (const bad of [{ version: '../x' }, { version: 'zzzzzzz' }, { point: '../R1' }, { issue: 0 }, { round: '1/..' }]) assert.throws(() => io.addShot({ ...base, ...bad }));
    for (let i = 0; i < 12; i++) { fs.writeFileSync(src, Buffer.concat([PNG, Buffer.from([i])])); io.addShot(base); }
    fs.writeFileSync(src, Buffer.concat([PNG, Buffer.from('zz')]));
    assert.throws(() => io.addShot(base), /12 枚/);
});

test('絵を読む口: 決めた場所の外・シンボリックリンク・絶対パス・画像でないもの・大きすぎるものは読まない', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'secret.png'), PNG);
    const pics = path.join(dir, 'notes', 'epic-7');
    fs.mkdirSync(path.join(pics, 'screens'), { recursive: true });
    fs.writeFileSync(path.join(pics, 'screens', 'ok.png'), PNG);
    fs.writeFileSync(path.join(pics, 'top.png'), PNG);
    fs.writeFileSync(path.join(pics, 'text.png'), 'DEV=1');
    fs.writeFileSync(path.join(pics, 'big.png'), Buffer.concat([PNG, Buffer.alloc(io.SHOT_BYTES_MAX)]));
    fs.symlinkSync(path.join(dir, 'secret.png'), path.join(pics, 'link.png'));
    const read = (file, issue = 7) => io.readAgreed(dir, { issue, file });
    assert.strictEqual(read('ok.png').type, 'image/png');
    assert.strictEqual(read('top.png').type, 'image/png');
    for (const f of ['../../secret.png', path.join(dir, 'secret.png'), 'link.png', 'text.png', 'big.png', 'none.png', '', null, 'screens/ok.png', '..']) assert.strictEqual(read(f), null, String(f));
    // フォルダごと外を指すリンクも断る
    fs.mkdirSync(path.join(dir, 'out', 'screens'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'out', 'screens', 'x.png'), PNG);
    fs.symlinkSync(path.join(dir, 'out'), path.join(dir, 'notes', 'epic-8'));
    assert.strictEqual(read('x.png', 8), null);
    assert.strictEqual(io.readShot(path.join(dir, 'none'), { issue: 7, round: 1, version: 'aaaaaaa', file: '../../secret.png' }), null);
});

test('片づけ: 閉じた EPIC の絵だけを消す。板に無いものは、30 日たつまで残す', () => {
    const day = 86400000;
    const dirs = [{ issue: 1, at: 99 * day }, { issue: 2, at: 99 * day }, { issue: 3, at: 99 * day }, { issue: 4, at: 1 * day }];
    const items = [{ issue: 1, status: 'Close' }, { issue: 2, status: 'In Progress' }];
    assert.deepStrictEqual(v.shotDirsToDrop(dirs, items, 100 * day), [1, 4]);
    const root = path.join(tmp(), 's');
    for (const n of [1, 2]) io.addMissing({ root, issue: n, round: 1, version: 'aaaaaaa', point: 'R1', reason: 'x', now: 1 });
    assert.deepStrictEqual(io.sweepShots({ root, items, now: Date.now() }), [1]);
    assert.deepStrictEqual(fs.readdirSync(root), ['2']);
    assert.deepStrictEqual(io.sweepShots({ root: path.join(root, 'none'), items, now: 1 }), []);
    // 板に無くても、回のフォルダに新しい版を足したばかりなら残す
    const old = new Date(Date.now() - 40 * day);
    fs.utimesSync(path.join(root, '2'), old, old);
    assert.deepStrictEqual(io.sweepShots({ root, items: [], now: Date.now() }), []);
    fs.utimesSync(path.join(root, '2', 'round-1'), old, old);
    assert.deepStrictEqual(io.sweepShots({ root, items: [], now: Date.now() }), [2]);
});
